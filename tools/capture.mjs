// A screenshot tool for Tidewing's own pages (a development aid, not part of the game): it
// starts a headless Chrome, opens a URL, waits until the page says its frame is ready
// (window.__shotReady), saves a PNG and prints any console error it saw on the way.
//
//   node tools/capture.mjs "<url>" <output.png> [timeoutMs]

import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const [url, output, timeoutArg, evalArg] = process.argv.slice(2);
if (!url || !output) {
  console.error('usage: node tools/capture.mjs "<url>" <output.png> [timeoutMs]');
  process.exit(2);
}
const timeout = Number(timeoutArg ?? 20000);
const port = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), 'tidewing-chrome-'));

const chrome = spawn(CHROME, [
  '--headless=new',
  '--disable-gpu',
  '--hide-scrollbars',
  '--window-size=1280,720',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${profile}`,
  '--no-first-run',
  '--no-default-browser-check',
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function version() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) return await response.json();
    } catch {
      // Chrome is not listening yet.
    }
    await sleep(100);
  }
  throw new Error('Chrome never answered on its debugging port');
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url);
    const pending = new Map();
    let nextId = 1;
    const events = [];
    socket.onmessage = (message) => {
      const data = JSON.parse(message.data);
      if (data.id !== undefined && pending.has(data.id)) {
        const { resolve: done, reject: fail } = pending.get(data.id);
        pending.delete(data.id);
        if (data.error) fail(new Error(data.error.message));
        else done(data.result);
      } else if (data.method) {
        events.push(data);
      }
    };
    socket.onerror = (error) => reject(error);
    socket.onopen = () => resolve({
      send(method, params = {}) {
        const id = nextId++;
        socket.send(JSON.stringify({ id, method, params }));
        return new Promise((done, fail) => pending.set(id, { resolve: done, reject: fail }));
      },
      events,
      close: () => socket.close(),
    });
  });
}

try {
  await version();
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const page = targets.find((target) => target.type === 'page');
  const client = await connect(page.webSocketDebuggerUrl);
  const problems = [];
  await client.send('Runtime.enable');
  await client.send('Page.enable');
  await client.send('Log.enable');
  await client.send('Page.navigate', { url });

  // The tab is still loading when it opens: wait for its page, retrying while its context is replaced.
  async function evaluate(expression, options = {}) {
    for (let attempt = 0; attempt < 120; attempt += 1) {
      try {
        return await client.send('Runtime.evaluate', { expression, returnByValue: true, ...options });
      } catch (error) {
        if (attempt === 119) throw error;
        await sleep(100);
      }
    }
    return null;
  }
  while ((await evaluate('document.readyState')).result?.value !== 'complete') await sleep(100);
  await sleep(300);
  // The view is the game's own 1280x720 logical area: the window's chrome does not decide it.
  await client.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });

  const started = Date.now();
  let ready = false;
  while (!evalArg && Date.now() - started < timeout) {
    const result = await evaluate('window.__shotReady === true');
    if (result.result?.value === true) {
      ready = true;
      break;
    }
    await sleep(150);
  }
  for (const event of client.events) {
    if (event.method === 'Runtime.exceptionThrown') problems.push(event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text);
    if (event.method === 'Log.entryAdded' && event.params.entry.level === 'error') problems.push(event.params.entry.text);
    if (event.method === 'Runtime.consoleAPICalled' && event.params.type === 'error') problems.push(event.params.args.map((arg) => arg.value ?? arg.description).join(' '));
  }
  if (!ready) console.error(`capture: the page never said it was ready (${url})`);
  for (const problem of problems) console.error(`console: ${problem}`);
  if (evalArg) {
    const evaluated = await evaluate(evalArg, { awaitPromise: true });
    console.log(JSON.stringify(evaluated.result?.value ?? evaluated.result?.description ?? null, null, 2));
  }
  const jpeg = output.toLowerCase().endsWith('.jpg') || output.toLowerCase().endsWith('.jpeg');
  const shot = await client.send('Page.captureScreenshot', jpeg ? { format: 'jpeg', quality: 90 } : { format: 'png' });
  writeFileSync(output, Buffer.from(shot.data, 'base64'));
  console.log(`${output} written${ready ? '' : ' (not ready)'}`);
  client.close();
} finally {
  chrome.kill();
  await sleep(300);
  try {
    rmSync(profile, { recursive: true, force: true });
  } catch {
    // The profile folder can stay if Chrome still holds it; it is a temp folder.
  }
}
