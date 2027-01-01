import { apart, linesOf } from './chart';

test('a line goes through every lap, and ends where a driver stopped', () => {
  const orders = [
    { order: ['A', 'B'], out: new Set() },
    { order: ['B', 'A'], out: new Set() },
    { order: ['B', 'A'], out: new Set(['A']) },
  ];
  expect(linesOf(orders, (lap) => lap * 10, (place) => place * 5)).toEqual({ A: 'M0.0,5.0L10.0,10.0', B: 'M0.0,10.0L10.0,5.0L20.0,5.0' });
});

describe('apart', () => {
  test('leaves labels alone that have room', () => expect(apart([10, 30, 50], 13, 90)).toEqual([10, 30, 50]));
  test('moves the lower ones down', () => expect(apart([10, 19, 28], 13, 90)).toEqual([10, 23, 36]));
  test('and everyone up at the bottom', () => expect(apart([70, 79, 88], 13, 90)).toEqual([64, 77, 90]));
});
