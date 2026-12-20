// Sound, made rather than loaded: the engine is two detuned oscillators through a low-pass, the
// wind is filtered noise, and every cue (a marker, the crate, a touchdown, the crash) is a short
// envelope on those. Nothing here is a file, so the game stays a few static sources. Browsers
// start audio only after a gesture, so start() is called on the first key or click.

export function createAudio() {
  let context = null;
  let master = null;
  let engineGain = null;
  let engineFilter = null;
  let oscillators = [];
  let windGain = null;
  let muted = false;

  function start() {
    if (context !== null) return;
    const Audio = window.AudioContext ?? window.webkitAudioContext;
    if (!Audio) return;
    context = new Audio();
    master = context.createGain();
    master.gain.value = 0.5;
    master.connect(context.destination);

    engineGain = context.createGain();
    engineGain.gain.value = 0;
    engineFilter = context.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    engineGain.connect(engineFilter);
    engineFilter.connect(master);

    for (const [type, detune] of [['sawtooth', 0], ['square', 7], ['sawtooth', -11]]) {
      const oscillator = context.createOscillator();
      oscillator.type = type;
      oscillator.frequency.value = 62;
      oscillator.detune.value = detune;
      oscillator.connect(engineGain);
      oscillator.start();
      oscillators.push(oscillator);
    }

    // Wind: two seconds of noise, looped through a band-pass.
    const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i += 1) {
      const white = Math.random() * 2 - 1;
      last = last * 0.96 + white * 0.04;
      data[i] = last * 3.2;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const windFilter = context.createBiquadFilter();
    windFilter.type = 'bandpass';
    windFilter.frequency.value = 900;
    windFilter.Q.value = 0.6;
    windGain = context.createGain();
    windGain.gain.value = 0;
    source.connect(windFilter);
    windFilter.connect(windGain);
    windGain.connect(master);
    source.start();
  }

  /** Follow the aircraft: the engine's pitch and level from throttle, the wind from speed. */
  function update(throttle, speed, engineOn, stalled) {
    if (context === null) return;
    const now = context.currentTime;
    const level = engineOn ? 0.06 + throttle * 0.12 : 0;
    engineGain.gain.setTargetAtTime(level, now, 0.08);
    engineFilter.frequency.setTargetAtTime(300 + throttle * 900, now, 0.1);
    for (const oscillator of oscillators) {
      oscillator.frequency.setTargetAtTime(52 + throttle * 66 + speed * 0.22, now, 0.1);
    }
    windGain.gain.setTargetAtTime(Math.min(0.16, speed / 520), now, 0.2);
    if (stalled && engineOn) engineFilter.frequency.setTargetAtTime(1800, now, 0.05);
  }

  /** A short tone with an envelope: the seed of every cue. */
  function tone(frequency, duration, type = 'sine', gain = 0.18, slide = 0) {
    if (context === null || muted) return;
    const now = context.currentTime;
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, now);
    if (slide !== 0) oscillator.frequency.exponentialRampToValueAtTime(Math.max(30, frequency + slide), now + duration);
    envelope.gain.setValueAtTime(0.0001, now);
    envelope.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    envelope.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.start(now);
    oscillator.stop(now + duration + 0.02);
  }

  function noise(duration, gain = 0.2, frequency = 1200) {
    if (context === null || muted) return;
    const now = context.currentTime;
    const frames = Math.floor(context.sampleRate * duration);
    const buffer = context.createBuffer(1, frames, context.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < frames; i += 1) data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = frequency;
    const envelope = context.createGain();
    envelope.gain.value = gain;
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(master);
    source.start(now);
  }

  return {
    start,
    update,
    ring() {
      tone(880, 0.16, 'triangle', 0.15);
      tone(1320, 0.24, 'triangle', 0.11);
    },
    crate() {
      tone(420, 0.18, 'square', 0.12, -180);
      noise(0.2, 0.1, 700);
    },
    touchdown() {
      noise(0.32, 0.32, 500);
      tone(96, 0.3, 'sine', 0.2, -40);
    },
    crash() {
      noise(0.9, 0.45, 380);
      tone(70, 0.8, 'sawtooth', 0.22, -40);
    },
    chime() {
      tone(660, 0.2, 'sine', 0.12);
      tone(990, 0.34, 'sine', 0.1);
    },
    toggle() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.5;
      return muted;
    },
  };
}
