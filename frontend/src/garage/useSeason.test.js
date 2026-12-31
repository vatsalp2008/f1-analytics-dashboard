import { readData } from '../testing/data';
import { seasonFacts } from './useSeason';

test('seasonFacts puts the standings and the drivers together', () => {
  const facts = seasonFacts(2026, readData('2026/season.json'), readData('2026/standings.json'));
  expect(facts.drivers.VER).toMatchObject({ code: 'VER', name: 'Max Verstappen', number: '3', pos: 2, points: 341 });
  expect(facts.teams.redbull).toMatchObject({ pos: 3, points: 485 });
  expect(Object.keys(facts.teams)).toHaveLength(11);
});

test('seasonFacts copes with either file missing', () => {
  expect(seasonFacts(2026, null, null)).toMatchObject({ drivers: {}, teams: {} });
  expect(seasonFacts(2026, readData('2026/season.json'), null).drivers.LEC).toMatchObject({ name: 'Charles Leclerc' });
  expect(seasonFacts(2026, null, readData('2026/standings.json')).drivers.LEC.pos).toBeGreaterThan(0);
});
