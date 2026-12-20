// The sorties: what each one asks for and how hard it is. A sortie is always the same shape of
// job (fly the course, drop the crate, come home), and the list here decides how many rings,
// how tight the drop, how much the course winds and what the briefing says.

export const SORTIE_LENGTH = 6;

/** The sortie's parameters by its number, 0-based: the first is a check ride, later ones bite. */
export function sortieFor(index) {
  const n = Math.max(0, index);
  const ringCount = 4 + Math.min(6, n);
  const dropRadius = Math.max(22, 52 - n * 4);
  const wind = Math.min(9, n * 1.6);
  const names = [
    'Coastal check ride',
    'Lighthouse supply run',
    'Reef survey',
    'Night ferry',
    'Ridge mail',
    'Fog patrol',
  ];
  const briefs = [
    'Thread the markers along the headland, drop the crate on the beacon, and put it back down on the strip.',
    'The lighthouse keeper is out of coffee. Fly the course, drop wide of the tower, and land.',
    'Count the markers over the reef, then bring the survey crate home to the airstrip.',
    'A short hop in a crosswind: keep the wings level on the approach or the strip will get away from you.',
    'Climb the ridge line, hold the course, and get the mail down the other side in one piece.',
    'Low cloud, a tight course and a small drop zone. Slow is smooth; smooth is fast.',
  ];
  const k = n % names.length;
  return {
    index: n,
    name: names[k],
    brief: briefs[k],
    ringCount,
    dropRadius,
    ringRadius: Math.max(14, 24 - n),
    wind,
    turn: 0.32 + Math.min(0.3, n * 0.05),
    ringSpacing: 360 + Math.min(160, n * 22),
  };
}

