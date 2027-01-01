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

const TALL = 0.66; // a podium with people on it, of its width
const LOW = 560; // windows lower than this have less to say
// The top of the page over a podium, and the words there: [in windows this high, so many pixels]. What shows at which height is in predict.css
const ABOVE = {
  podium: [[LOW, 226], [0, 122]], 'podium-ahead': [[LOW, 262], [0, 122]],
  podiums: [[LOW, 306], [0, 92]], 'podiums-ahead': [[640, 384], [LOW, 240], [345, 174], [0, 150]],
  finish: [[LOW, 292], [0, 146]], score: [[LOW, 292], [0, 146]],
};
const ABOVE_STACKED = 200;
const BAR = 74; // the top bar
const NARROW = 620; // windows with no room for a podium beside the lettering

/** Calling a race: the floor, and how wide each podium on it is. The columns are those in predict.css. */
function podiums(view, vw, vh, stacked) {
  const two = view.startsWith('podiums');
  const gut = gutter(vw);
  const low = !stacked && vh < LOW;
  const room = stacked ? vw - gut * 2 : (vw - gut * 2 - 26) * 0.47; // the column's width
  const center = stacked ? vw / 2 : vw - gut - room / 2;
  const most = stacked ? Math.min(room, 520) : room * 0.96; // and a single podium's, at most
  const above = stacked ? ABOVE_STACKED : ABOVE[view].find(([height]) => vh >= height)[1];
  const floor = stacked ? above + most * TALL : vh - (low ? 74 : 142);
  const stand = Math.min(two ? room * 0.475 : most, (floor - above) / TALL);
  const caps = Math.min(most * 0.16, floor - above);
  const shoulders = floor - stand * (two ? 0.6 : 0.56);
  return { car: 0, floor, stand, left: center, word: { width: most * 0.98, caps, base: stacked ? shoulders : Math.max(shoulders, above + caps), center } };
}

/** Who would be champion: their name on the wall with the podium of the season beside it, or under it on a phone. */
function season(vw, vh) {
  const gut = gutter(vw);
  if (vw < NARROW) {
    const stand = Math.min(vw - gut * 2, 264);
    const word = { width: vw - gut * 2, caps: vw * 0.14, base: BAR + vw * 0.14, center: vw / 2 };
    return { car: 0, floor: word.base + stand * TALL - 12, stand, left: vw / 2, word };
  }
  const floor = Math.min(310, Math.max(158, vh * 0.26));
  const stand = Math.min(vw * 0.3, (floor - BAR - 4) / TALL);
  return { car: 0, floor, stand, left: vw - gut - stand / 2, word: { width: vw - gut * 2 - stand - 32, caps: floor - BAR - 20, base: floor - 10, center: null } };
}

const ASKED = 130; // what's asked, over the picture on a phone. Also in daily.css
const SHARE = 0.41; // of the page is for the question, beside the picture. Also in daily.css
const BIG = [1360, 900]; // from this size up, what's beside the picture and below it is bigger. Also in daily.css

/** The daily challenge: the picture on the wall, and once it's over the answer's name where the question was. */
function daily(vw, vh, stacked) {
  const gut = gutter(vw);
  if (stacked) return { car: 0, floor: BAR + ASKED + Math.min(vw * 0.68, 420), left: vw / 2, word: { width: vw - gut * 2, caps: ASKED - 34, base: BAR + ASKED - 22, center: null } };
  const least = Math.min(680, 420 + Math.max(0, 1200 - vw) * 0.4); // for what's beside the picture: the narrower, the taller
  const floor = Math.min(700, Math.max(least, vh - (vw >= BIG[0] && vh >= BIG[1] ? 268 : 236)));
  return { car: 0, floor, left: vw / 2, word: { width: (vw - gut * 2 - 34) * SHARE, caps: floor * 0.19, base: BAR + 8 + floor * 0.19, center: null } };
}

/**
 * `view` is 'pick' (a driver on each side, car in front), 'dash' (car in the top right corner),
 * 'races' (the same, smaller, beside the season's number), 'race' (no car: the circuit's name
 * high on the wall, between the replay page's panels), or 'podium', 'podiums', 'finish' and 'score'
 * (no car either: the name hangs behind one podium, two, or one with the points above it, to the
 * right of the board or above it), the first two also with '-ahead' for a race that's still to come, 'title'
 * (the champion's name beside the podium of a season) or 'daily' (an answer's name beside a picture, or over it).
 * Returns the car's width and centre, the line it stands on, and the box for the lettering:
 * its width, its tallest capitals, the line it sits on, and its centre (null: against the left edge).
 * With podiums, also how wide each is: `stand`.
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
  if (view in ABOVE) return podiums(view, vw, vh, stacked);
  if (view === 'title') return season(vw, vh);
  if (view === 'daily') return daily(vw, vh, stacked);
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
