import { readData } from '../testing/data';
import { circuitOfTheDay, dayOf, readGuess, saveGuess } from './daily';

const ids = Object.keys(readData('circuits.json'));
const day = (n) => new Date(Date.UTC(2027, 0, 1 + n)).toISOString().slice(0, 10);

describe('circuitOfTheDay', () => {
  it('is the same for everyone all day, whatever order the circuits come in', () => {
    expect(circuitOfTheDay([...ids].reverse(), '2027-03-14')).toEqual(circuitOfTheDay(ids, '2027-03-14'));
  });

  it('offers three circuits, one of them right, and not always in the same spot', () => {
    const spots = new Set();
    for (let n = 0; n < 60; n += 1) {
      const { answer, options } = circuitOfTheDay(ids, day(n));
      expect(new Set(options).size).toBe(3);
      expect(options).toContain(answer);
      spots.add(options.indexOf(answer));
    }
    expect(spots.size).toBe(3);
  });

  it('goes round every circuit before any comes back', () => {
    const first = Math.ceil(Date.parse(day(0)) / 86400000 / ids.length) * ids.length - Date.parse(day(0)) / 86400000;
    const lap = Array.from({ length: ids.length }, (_, k) => circuitOfTheDay(ids, day(first + k)).answer);
    expect(new Set(lap).size).toBe(ids.length);
  });
});

test('dayOf is the visitor’s own date', () => {
  expect(dayOf(new Date(2027, 2, 4, 23, 59))).toBe('2027-03-04');
});

test('an answer is only remembered for its own day', () => {
  const kept = new Map();
  vi.stubGlobal('window', { localStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) } });
  expect(readGuess('2027-03-14')).toBeNull();
  saveGuess('2027-03-14', 'monza');
  expect(readGuess('2027-03-14')).toBe('monza');
  expect(readGuess('2027-03-15')).toBeNull();
  vi.unstubAllGlobals();
});
