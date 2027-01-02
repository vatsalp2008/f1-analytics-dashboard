import { count, lapTime, lastName, ordinal } from './format';

test('surnames', () => {
  expect(lastName('Andrea Kimi Antonelli')).toBe('Antonelli');
  expect(lastName('LEC')).toBe('LEC');
  expect(lastName(undefined)).toBe('');
});

test('places', () => {
  expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd']);
});

test('lap times', () => {
  expect(lapTime(88.111)).toBe('1:28.111');
  expect(lapTime(59.9996)).toBe('1:00.000'); // never 0:60.000
});

test('numbers of things', () => {
  expect([count(1, 'point'), count(0, 'point'), count(12.5, 'point')]).toEqual(['1 point', '0 points', '12.5 points']);
});
