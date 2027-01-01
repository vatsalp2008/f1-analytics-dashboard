/** Where the car, the floor and the team's name go for a window of `vw` by `vh` pixels. No drawing here. */

const CAR_HEIGHT = 0.2465; // of its width: every cut-out has the same proportions
const CAPS = 0.69; // height of a capital letter, of the type size
export const PHONE = 900; // at this width and below, everything stacks
const UPRIGHT = 5 / 4; // but in a small window wider than this, the garage itself is laid out as in a big one

export const gutter = (vw) => Math.min(44, Math.max(16, vw * 0.026)); // same as --gut in base.css

/**
 * The lettering on an upright phone, in the free wall between the question and the drivers' names.
 * Both are sized in garage.css, and the names end a third of the way down.
 */
function wordAboveNames(vw, vh) {
  const question = Math.min(44, Math.max(20, vh * 0.042)) + Math.min(vw * 0.064, Math.max(26, vw * 0.033));
  const names = Math.max(46, vw * 0.076) * 0.92 + Math.max(24, vw * 0.033) + 20;
  const base = vh * 0.33 - names - 14;
  return { width: vw * 0.95, caps: Math.max(22, base - question - 16), base, center: vw / 2 };
}

/**
 * `view` is 'pick' (a driver on each side, car in front), 'dash' (car in the top right corner),
 * 'races' (the same, smaller, beside the season's number) or 'race' (no car: the circuit's name
 * high on the wall, between the replay page's panels).
 * Returns the car's width and centre, the line it stands on, and the box for the lettering:
 * its width, its tallest capitals, the line it sits on, and its centre (null: against the left edge).
 * `phone` is passed in where a scrollbar makes the page narrower than the window the style sheet goes by.
 */
export function stageLayout(view, vw, vh, phone = vw <= PHONE) {
  const gut = gutter(vw);
  const stacked = phone && vw / vh <= UPRIGHT;
  if (view === 'pick') {
    if (stacked) return { car: vw * 1.04, floor: vh * 0.8, left: vw / 2, word: wordAboveNames(vw, vh) };
    return { car: Math.min(vw * 0.8, vh * 1.42), floor: vh * 0.87, left: vw / 2, word: { width: vw * 0.95, caps: vh * 0.3, base: vh * 0.5, center: vw / 2 } };
  }
  if (view === 'race') {
    const floor = vh * 0.27;
    return { car: 0, floor, left: vw / 2, word: { width: Math.max(120, vw - 2 * (gut + 330)), caps: vh * 0.12, base: floor - vh * 0.02, center: vw / 2 } };
  }
  if (view === 'races') {
    const car = stacked ? vw * 0.56 : Math.min(vw * 0.34, 600);
    const floor = (stacked ? 70 : 76) + car * CAR_HEIGHT;
    return { car, floor, left: vw - gut - car / 2, word: { width: vw - gut * 2 - car * 1.04, caps: car * (stacked ? 0.21 : 0.19), base: floor - 10, center: null } };
  }
  const car = stacked ? vw * 0.92 : Math.min(vw * 0.43, 760);
  const floor = stacked ? 84 + car * 0.26 : 80 + car * CAR_HEIGHT * 0.93;
  return {
    car,
    floor,
    left: stacked ? vw / 2 : vw - gut - car / 2,
    word: { width: stacked ? vw - gut * 2 : vw - gut * 2 - car * 0.62, caps: stacked ? 80 : car * 0.18, base: floor - (stacked ? 40 : 12), center: null },
  };
}

export const STRETCHES = [125, 112, 100, 88, 76, 62];

/**
 * The widest lettering that fills `width` with capitals up to `caps` tall: short names
 * stretch, long ones condense. `ems` is the name's width at each of STRETCHES, per pixel of type size.
 */
export function fitWord(ems, letters, width, caps) {
  const size = caps / CAPS;
  const fits = ems.findIndex((em) => em * size <= width);
  if (fits < 0) return { stretch: STRETCHES.at(-1), size: width / ems.at(-1), gap: 0 };
  return { stretch: STRETCHES[fits], size, gap: Math.min(size * 0.05, Math.max(0, (width - ems[fits] * size) / letters)) };
}

/** The stage's measurements as CSS variables. `word` is what fitWord() chose. */
export function stageVars(layout, word, vw) {
  const { center, base } = layout.word;
  return {
    '--car-w': `${layout.car}px`,
    '--car-left': `${layout.left}px`,
    '--floor': `${layout.floor}px`,
    '--word-top': `${base - word.size * 0.71}px`,
    '--word-size': `${word.size}px`,
    '--word-stretch': `${word.stretch}%`,
    '--word-gap': `${word.gap}px`,
    '--word-left': center === null ? `${gutter(vw)}px` : `${center + word.gap / 2}px`,
    '--word-shift': center === null ? '0' : '-50%',
  };
}
