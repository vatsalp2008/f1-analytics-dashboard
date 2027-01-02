import { clockText, gapText, lapText, momentWords } from './words';

test('gaps, as on a timing screen', () => {
  expect([null, { seconds: 0.04 }, { seconds: 12.34 }, { laps: 1 }, { laps: 3 }].map(gapText)).toEqual(['', '+0.0', '+12.3', '+1 lap', '+3 laps']);
});

test('the race clock', () => {
  expect([-4, 0, 9.9, 95, 3600, 5025].map(clockText)).toEqual(['0:00', '0:00', '0:09', '1:35', '1:00:00', '1:23:45']);
});

test('lap times to a tenth', () => {
  expect([91.777, 59.96, 103.82].map(lapText)).toEqual(['1:31.8', '1:00.0', '1:43.8']);
});

test('a moment in words: with the name in the race’s list, without it in the driver’s own', () => {
  const name = (i) => ['Leclerc', 'Russell'][i];
  const say = (m) => [momentWords({ car: 0, ...m }, name), momentWords({ car: 0, ...m }, name, true)];
  expect(say({ kind: 'pass', other: 1, pos: 1 })).toEqual(['Leclerc passed Russell for the lead', 'Passed Russell for the lead']);
  expect(say({ kind: 'passed', other: 1, pos: 2 })).toEqual(['Leclerc lost the lead to Russell', 'Lost the lead to Russell']);
  expect(say({ kind: 'passed', other: 1, pos: 11 })[1]).toBe('Lost 10th to Russell');
  expect(say({ kind: 'inherited', other: 1, pos: 1 })[0]).toBe('Leclerc took the lead as Russell stopped');
  expect(say({ kind: 'grid', pos: 3, after: null })[1]).toBe('Started 3rd');
  expect(say({ kind: 'pit', tyre: null, stopped: null })[1]).toBe('Made a pit stop');
  expect(say({ kind: 'pit', tyre: 'I', stopped: 3 })[1]).toBe('Pitted for intermediate tyres, 3.0 s');
  expect(say({ kind: 'finish', pos: 1, official: 1 })[1]).toBe('Won the race');
  expect(say({ kind: 'finish', pos: 4, official: 4 })[1]).toBe('Finished 4th');
  expect(momentWords({ kind: 'VSC' }, name)).toBe('Virtual safety car');
});
