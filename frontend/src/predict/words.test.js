import { readData } from '../testing/data';
import { lapOrders, officialOrder } from './laps';
import { afterwards, agreement, lead, verdict } from './words';

const names = { AAA: 'Ann', BBB: 'Ben', CCC: 'Cat', DDD: 'Dan', EEE: 'Eve', FFF: 'Fay' };

test('lead', () => {
  expect(lead({ you: 31, model: 6 })).toBe('You lead the model by 25');
  expect(lead({ you: 4, model: 6 })).toBe('The model leads you by 2');
  expect(lead({ you: 9, model: 9 })).toBe('Level with the model');
});

test('agreement', () => {
  const you = ['AAA', 'BBB', 'CCC'];
  expect(agreement(you, ['DDD', 'EEE', 'FFF'], names)).toBe('You don’t agree on anyone.');
  expect(agreement(you, you, names)).toBe('You agree on all three.');
  expect(agreement(you, ['BBB', 'AAA', 'DDD'], names)).toBe('You both have Ann and Ben, on different steps.');
  expect(agreement(you, ['AAA', 'BBB', 'DDD'], names)).toBe('You agree on Ann and Ben.');
  expect(agreement(you, ['AAA', 'CCC', 'BBB'], names)).toBe('You agree on Ann, and both have Ben and Cat somewhere.');
});

test('verdict', () => {
  expect(verdict({ you: 6, model: 4, quali: 5 })).toEqual({ title: 'You beat the model', more: 'Copying the qualifying order would have scored 5 points.' });
  expect(verdict({ you: 1, model: 4, quali: 9 })).toEqual({ title: 'The model beat you', more: 'Copying the qualifying order would have beaten you both, with 9 points.' });
  expect(verdict({ you: 4, model: 4, quali: 4 })).toEqual({ title: 'Level with the model', more: 'Copying the qualifying order would have done just as well, with 4 points.' });
  expect(verdict({ you: 0, model: 0, quali: 1 })).toEqual({ title: 'Nobody saw that coming', more: 'Copying the qualifying order would have beaten both of you, with 1 point.' });
  expect(verdict({ you: 0, model: 0, quali: 0 }).more).toBe('Copying the qualifying order would have scored nothing.');
});

test('afterwards: only where the stewards changed the podium', () => {
  const say = (path, known) => {
    const race = readData(path);
    return afterwards(race, lapOrders(race).at(-1).order, officialOrder(race).order, known);
  };
  expect(say('2025/races/R22.json', { NOR: 'Norris' })).toBe('Norris was on the podium, but was disqualified afterwards.');
  expect(say('2026/races/R06.json', { GAS: 'Gasly' })).toBe('Gasly crossed the line on the podium, but a penalty took it away.');
  expect(say('2026/races/R23.json', {})).toBe('');
});
