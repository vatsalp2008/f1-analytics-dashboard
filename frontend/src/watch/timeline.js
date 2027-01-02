/** The timeline's arithmetic: where things go along it. No drawing here. */

/** How far along the race a second is, 0 to 1. */
export const along = (player, t) => Math.min(1, Math.max(0, (t - player.start) / (player.end - player.start)));

/** Lap numbers to write under the line, with their places: as many as fit `width` pixels with room between them. */
export function lapMarks(player, width) {
  const { model } = player;
  const step = [5, 10, 20].find((s) => (width / model.totalLaps) * s >= 48) ?? 20;
  const marks = [];
  for (let lap = step; lap <= model.totalLaps; lap += step) marks.push({ lap, at: along(player, model.lapStart(lap)) });
  return marks;
}

/**
 * Moments as pins on the line. Those that would land on top of each other share one,
 * which shows the most important of them: {at, moments}.
 */
export function pins(player, moments, width, apart = 15) {
  const out = [];
  for (const m of moments) {
    const at = along(player, m.t);
    const last = out.at(-1);
    if (last && (at - last.at) * width < apart) last.moments.push(m);
    else out.push({ at, moments: [m] });
  }
  return out;
}

const WEIGHT = { win: 9, finish: 9, out: 8, lead: 7, inherited: 7, pass: 6, climb: 6, fight: 6, pit: 5, garage: 5, fall: 4, passed: 4, handed: 3, fastest: 2 };
/** The moment a pin stands for. */
export const foremost = (moments) => moments.reduce((best, m) => ((WEIGHT[m.kind] ?? 0) > (WEIGHT[best.kind] ?? 0) ? m : best));
