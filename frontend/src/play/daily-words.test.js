import { readData } from '../testing/data';
import { puzzleOf, TRIES } from './daily';
import { clues, direction, distance, ending, hint, HOW, lastRaceAt, left, missed, nameOf, QUESTIONS, reveal, running, shareText, SHOWN } from './daily-words';

const data = { circuits: readData('circuits.json'), seasons: [2025, 2026].map((season) => readData(`${season}/season.json`)) };
const puzzle = (kind, id) => { // the first time this one comes up
  for (let n = 1; n < 400; n += 1) {
    const p = puzzleOf(n, data);
    if (p.kind === kind && p.id === id) return p;
  }
  throw new Error(`${id} never came up`);
};

describe('what a miss says', () => {
  it('about a circuit: how far, and which way', () => {
    const monza = puzzle('circuit', 'monza');
    expect(hint(monza, 'imola')).toBe('240 km');
    expect(missed(monza, 'imola')).toBe('Not Imola: 240 km to the north-west of it.');
    expect(missed(monza, 'suzuka')).toMatch(/^Not Suzuka: 9,\d00 km to the west of it\.$/);
  });

  it('about a driver: higher or lower, and from which team', () => {
    const leclerc = puzzle('driver', '2026/LEC');
    expect(hint(leclerc, 'NOR')).toBe('Lower');
    expect(missed(leclerc, 'PIA')).toBe('Not Piastri: higher in the championship.');
    expect(hint(leclerc, 'HAM')).toBe('Lower');
    expect(missed(leclerc, 'HAM')).toBe('Not Hamilton: lower in the championship, and from the same team.');
  });

  it('about a race: earlier or later', () => {
    const hungary = puzzle('race', '2025/14');
    expect(nameOf(hungary, '14')).toBe('Hungaroring');
    expect(hint(hungary, '8')).toBe('Later');
    expect(missed(hungary, '24')).toBe('Not Abu Dhabi: earlier in the year.');
  });

  it('about a podium: who was there, and who stood on another step', () => {
    const japan = puzzle('podium', '2026/3'); // Antonelli, Piastri, Leclerc
    expect(missed(japan, 'ANT.LEC.RUS')).toBe('Antonelli: right. Leclerc: on another step. Russell: not on the podium.');
    expect(missed(japan, 'PIA.ANT.LEC')).toBe('Leclerc: right. Piastri and Antonelli: on another step.');
    expect(missed(japan, 'NOR.VER.HAM')).toBe('Norris, Verstappen and Hamilton: not on the podium.');
  });
});

test('distances and directions as people say them', () => {
  expect([88, 142, 1234, 9349, 14420].map(distance)).toEqual(['90 km', '140 km', '1,230 km', '9,300 km', '14,400 km']);
  expect([0, 44, 91, 200, 338, 359].map(direction)).toEqual(['north', 'north-east', 'east', 'south', 'north', 'north']);
});

test('the last race at a circuit', () => {
  expect(lastRaceAt('imola', data.seasons)).toEqual({ season: 2025, round: 7, winner: 'Verstappen' });
  expect(lastRaceAt('monza', data.seasons)).toMatchObject({ season: 2026, winner: 'Antonelli' });
  expect(lastRaceAt('istanbul', data.seasons)).toBeNull();
  const next = { ...data.seasons[1], season: 2027, races: data.seasons[1].races.map((r) => ({ ...r, circuitId: r.round === 1 ? 'istanbul' : r.circuitId, status: r.round < 9 ? 'completed' : 'scheduled' })) };
  const seasons = [next, ...data.seasons]; // 2027 as it is in June
  expect(['istanbul', 'monaco', 'silverstone', 'imola'].map((circuit) => lastRaceAt(circuit, seasons).season)).toEqual([2027, 2027, 2026, 2025]);
  expect(clues({ ...puzzle('circuit', 'istanbul'), answer: 'portimao', seasons }, 2)).toEqual(['Nobody raced here in 2025 or 2026.']);
});

describe('every puzzle', () => {
  const puzzles = Array.from({ length: 200 }, (_, i) => puzzleOf(i + 1, data));

  it('has a question, more help after each miss, and a whole answer', () => {
    for (const p of puzzles) {
      const all = clues(p, TRIES - 1);
      const { name, text, watch } = reveal(p);
      const words = [QUESTIONS[p.kind], SHOWN[p.kind](p), HOW[p.kind], ...all, name, text, watch?.label ?? ''];
      expect(all.length).toBe(p.kind === 'race' ? 4 : 3);
      expect(words.join(' ')).not.toMatch(/undefined|null|NaN|\[object/);
      if (p.kind !== 'circuit') expect(watch).toBeTruthy();
    }
  });

  it('doesn’t give itself away too soon', () => {
    for (const p of puzzles) {
      const told = [SHOWN[p.kind](p), ...clues(p, 2)].join(' ');
      if (p.kind !== 'podium') expect(told).not.toContain(nameOf(p, p.answer));
    }
  });
});

test('the clues come one at a time', () => {
  expect(clues(puzzle('circuit', 'vegas'), 1)).toEqual([]);
  expect(clues(puzzle('circuit', 'vegas'), 3)).toEqual([expect.stringMatching(/ won the last race here, in 2026\.$/), 'It’s in the United States.']);
  expect(clues(puzzle('podium', '2026/3'), 4)).toEqual(['Nobody on it started lower than 4th.', 'Antonelli won.', 'Piastri was second.']);
  const brazil = puzzle('podium', '2026/20');
  expect(clues(brazil, 2)).toEqual(['One of them started 21st.']); // as it really was, though one car never took the start
  expect(clues({ ...brazil, places: { ...brazil.places, VER: null } }, 2)).toEqual(['One of them started from the pit lane.']);
});

test('how it ended, and what to send to a friend', () => {
  expect([0, 3, 4].map(left)).toEqual(['Five tries', '2 tries left', '1 try left']);
  expect(ending({ misses: 0, won: true })).toBe('Right first time');
  expect(ending({ misses: 4, won: true })).toBe('Right on the last try');
  expect(ending({ misses: 5, won: false })).toBe('Not this time');
  expect(shareText(32, { misses: 2, won: true }, 'https://x/32')).toBe('F1 daily challenge No. 32\n🔴🔴🟢⚪⚪\nhttps://x/32');
  expect(shareText(32, { misses: 5, won: false }, 'https://x/32')).toBe('F1 daily challenge No. 32\n🔴🔴🔴🔴🔴\nhttps://x/32');
  expect([1, 5].map(running)).toEqual(['1 day', '5 days running']);
});
