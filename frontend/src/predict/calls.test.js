import { teamById } from '../teams';
import { readData } from '../testing/data';
import { actualTop3, podiumScore } from '../utils/podium-score';
import { callable, heartCall, nextToCall, parseCalls, pointsFor, putOn, resumeAt, takeOff, tally } from './calls';

const seasons = [2026, 2025].map((year) => readData(`${year}/season.json`));
const race = (season, round) => readData(`${season}/races/R${String(round).padStart(2, '0')}.json`);

test('parseCalls keeps what makes sense and drops the rest', () => {
  const good = { '2026/23': { pick: ['VER', null, 'HAD'], step: 0 }, '2025/1': { pick: ['NOR', 'VER', 'RUS'], step: 3 } };
  expect(parseCalls(JSON.stringify(good))).toEqual(good);
  const bad = { '2026/1': { pick: ['VER', null, 'HAD'], step: 1 }, '2026/2': { pick: ['VER'], step: 0 }, '2026/3': { pick: ['<b>', null, null], step: 0 }, '2026/4': null, '2026/5': { pick: ['VER', 'HAD', 'LEC'], step: 9 }, nonsense: good['2025/1'] };
  expect(parseCalls(JSON.stringify({ ...good, ...bad }))).toEqual(good);
  for (const raw of [null, '', '{', 'null', '7', '"x"', '[]']) expect(parseCalls(raw)).toEqual({});
});

test('putting drivers on the podium, moving them and taking them off', () => {
  expect(putOn([null, null, null], 'VER', 1)).toEqual([null, 'VER', null]);
  expect(putOn(['VER', 'HAD', null], 'LEC', 0)).toEqual(['LEC', 'HAD', null]);
  expect(putOn(['VER', 'HAD', null], 'HAD', 0)).toEqual(['HAD', 'VER', null]); // they swap
  expect(putOn(['VER', 'HAD', null], 'VER', 2)).toEqual([null, 'HAD', 'VER']);
  expect(putOn(['VER', 'HAD', 'LEC'], 'VER', 0)).toEqual(['VER', 'HAD', 'LEC']);
  expect(takeOff(['VER', 'HAD', null], 'VER')).toEqual([null, 'HAD', null]);
});

test('a call goes on at the score, or else at the model’s call, because a race starts from the lights', () => {
  expect([undefined, { step: 0 }, { step: 1 }, { step: 2 }, { step: 3 }].map(resumeAt)).toEqual([0, 0, 1, 1, 3]);
});

describe('heartCall', () => {
  it('is your driver, their team-mate and the quickest of the rest', () => {
    const last = race(2026, 23);
    expect(last.grid.slice(0, 2)).toEqual(['HAD', 'ANT']);
    expect(heartCall(last, teamById('ferrari'), 'LEC')).toEqual(['LEC', 'HAM', 'HAD']);
    expect(heartCall(last, teamById('redbull'), 'VER')).toEqual(['VER', 'HAD', 'ANT']);
    expect(heartCall(last, teamById('williams'), 'HAM')).toEqual(['HAM', 'SAI', 'HAD']); // anyone can go with any team
  });
  it('goes by who was racing for the team at the time', () => {
    expect(heartCall(race(2025, 10), teamById('redbull'), 'VER').slice(0, 2)).toEqual(['VER', 'TSU']);
    expect(heartCall(race(2025, 10), teamById('audi'), 'HUL').slice(0, 2)).toEqual(['HUL', 'BOR']); // Sauber then
    expect(heartCall(race(2025, 10), teamById('cadillac'), 'PER')).toBeNull(); // not in that race
    expect(heartCall(race(2026, 23), null, undefined)).toBeNull();
  });
});

test('the season’s file scores a podium just as the race’s own does, in every race', () => {
  for (const season of seasons) {
    for (const { round } of season.races) {
      const { result, modelOrder, grid } = race(season.season, round);
      const real = actualTop3(result);
      expect(pointsFor(season, round, real)).toEqual({ you: 9, model: podiumScore(modelOrder, real), quali: podiumScore(grid, real) });
    }
  }
});

test('over a whole season, copying qualifying beats the model', () => {
  const total = (season, who) => season.races.reduce((sum, r) => sum + pointsFor(season, r.round)[who], 0);
  expect(seasons.map((s) => [total(s, 'model'), total(s, 'quali')])).toEqual([[69, 79], [91, 122]]);
});

test('tally adds up the calls whose score you’ve seen, and names those still waiting', () => {
  const pick = actualTop3(race(2026, 23).result);
  const calls = { '2026/23': { pick, step: 3 }, '2025/1': { pick: ['NOR', 'VER', 'RUS'], step: 3 }, '2026/4': { pick, step: 1 }, '2026/5': { pick: [...pick.slice(0, 2), null], step: 0 } };
  expect(tally(calls, seasons)).toEqual({ races: 2, you: 18, model: pointsFor(seasons[0], 23).model + pointsFor(seasons[1], 1).model, quali: pointsFor(seasons[0], 23).quali + pointsFor(seasons[1], 1).quali, waiting: [{ season: 2026, round: 4, short: 'Miami GP' }] });
  expect(tally({}, seasons)).toMatchObject({ races: 0, you: 0, waiting: [] });
  const coming = { season: 2030, drivers: {}, races: [{ round: 1, short: 'Next GP', status: 'predicted' }] };
  expect(tally({ '2030/1': { pick, step: 1 } }, [coming])).toMatchObject({ races: 0, waiting: [] }); // not raced yet
});

test('nextToCall goes on through the season, then starts again, then tries another', () => {
  const small = [{ season: 2, races: [1, 2, 3, 4].map((round) => ({ round, short: `R${round}`, status: round < 4 ? 'completed' : 'scheduled' })) }, { season: 1, races: [{ round: 1, short: 'Old', status: 'completed' }] }];
  const locked = (...ids) => Object.fromEntries(ids.map((id) => [id, { pick: ['A', 'B', 'C'], step: 1 }]));
  expect(callable(small[0])).toHaveLength(3);
  expect(nextToCall(small, {}, 2, 1)).toEqual({ season: 2, round: 2, short: 'R2' });
  expect(nextToCall(small, locked('2/2'), 2, 1)).toMatchObject({ round: 3 });
  expect(nextToCall(small, locked('2/3'), 2, 3)).toMatchObject({ season: 2, round: 1 });
  expect(nextToCall(small, locked('2/1', '2/2', '2/3'), 2, 3)).toMatchObject({ season: 1, round: 1 });
  expect(nextToCall(small, locked('2/1', '2/2', '2/3', '1/1'), 2, 3)).toBeNull();
});
