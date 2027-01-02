import { readData } from '../testing/data';
import { againstMate, howLong, lastResults, momentText, nextSession, raceToCall, storiesAbout, timeLeft } from './facts';

const season = {
  season: 2030,
  races: [1, 2, 3].map((round) => ({ round, name: `Race ${round}`, status: round < 3 ? 'completed' : 'scheduled' })),
  drivers: {
    AAA: { team: 'Red', rounds: [{ round: 1, quali: 1, finish: '1' }, { round: 2, quali: 5, finish: 'DNF' }] },
    BBB: { team: 'Red', rounds: [{ round: 1, quali: 2, finish: 'DNF' }, { round: 2, quali: 3, finish: '9' }] },
    CCC: { team: 'Blue', rounds: [{ round: 1, team: 'Red', quali: 9, finish: '4' }, { round: 2, quali: 1, finish: '1' }] },
  },
};

test('lastResults: the latest five, oldest first', () => {
  expect(lastResults(season, 'AAA')).toEqual([{ round: 1, race: 'Race 1', finish: '1' }, { round: 2, race: 'Race 2', finish: 'DNF' }]);
  expect(lastResults(season, 'AAA', 1)).toHaveLength(1);
  expect(lastResults(season, 'ZZZ')).toEqual([]);
});

describe('againstMate', () => {
  it('counts a retirement as finishing behind a team-mate who got home', () => {
    expect(againstMate(season, 'AAA')).toEqual({ mate: 'BBB', quali: [1, 1], race: [1, 1] });
  });

  it('only counts races for the same team', () => {
    expect(againstMate(season, 'CCC')).toMatchObject({ quali: [0, 1] }); // one race at Red, none with a team-mate at Blue
    expect(againstMate(season, 'ZZZ')).toBeNull();
    // 2026: Lawson had three races at Red Bull, but his team-mate was Lindblad
    expect(againstMate(readData('2026/season.json'), 'LAW').mate).toBe('LIN');
  });

  it('is the same score from both sides', () => {
    const real = readData('2026/season.json');
    const [a, b] = [againstMate(real, 'LEC'), againstMate(real, 'HAM')];
    expect([a.mate, b.mate]).toEqual(['HAM', 'LEC']);
    expect(a.quali).toEqual([...b.quali].reverse());
    expect(a.race).toEqual([...b.race].reverse());
  });
});

describe('raceToCall', () => {
  const next = { season: 2030, round: 3 };
  const locked = (...rounds) => Object.fromEntries(rounds.map((round) => [`2030/${round}`, { pick: ['AAA', 'BBB', 'CCC'], step: 1 }]));
  const unseen = [{ season: 2030, round: 2, short: 'Race 2' }];

  it('is the next race once the model has called it, until you have too', () => {
    expect(raceToCall(season, next, {}, [], '2030-01-01')).toEqual({ ...next, state: 'next' });
    expect(raceToCall(season, next, { '2030/3': { pick: ['AAA', null, null], step: 0 } }, [], '2030-01-01').state).toBe('next'); // still choosing
    expect(raceToCall(season, next, locked(3), [], '2030-01-01')).toEqual({ ...next, state: 'called' });
  });

  it('is a race run since you called it, unless the next one still needs your call', () => {
    expect(raceToCall(season, null, locked(2), unseen, '2030-01-01')).toEqual({ season: 2030, round: 2, state: 'run' });
    expect(raceToCall(season, next, locked(2, 3), unseen, '2030-01-01')).toEqual({ season: 2030, round: 2, state: 'run' });
    expect(raceToCall(season, next, locked(2), unseen, '2030-01-01').state).toBe('next');
  });

  it('is otherwise a finished race you haven’t called, a different one each day', () => {
    const days = ['2030-01-01', '2030-01-02'];
    expect(new Set(days.map((d) => raceToCall(season, null, {}, [], d).round))).toEqual(new Set([1, 2]));
    for (const d of days) expect(raceToCall(season, null, locked(1), [], d)).toEqual({ season: 2030, round: 2, state: 'open' });
    expect(raceToCall(season, null, locked(1, 2), [], days[0])).not.toBeNull(); // all called: go round again
    expect(raceToCall({ season: 2030, races: [] }, null, {}, [], days[0])).toBeNull();
  });
});

test('momentText', () => {
  const name = (code) => ({ RUS: 'Russell' }[code]);
  expect(momentText({ kind: 'pass', other: 'RUS', pos: 1 }, name)).toBe('Passed Russell for the lead');
  expect(momentText({ kind: 'pass', other: 'RUS', pos: 3 }, name)).toBe('Passed Russell for 3rd');
  expect(momentText({ kind: 'start', gained: 5 }, name)).toBe('Gained 5 places on lap one');
  expect(momentText({ kind: 'win' }, name)).toBe('Won the race');
});

test('nextSession: the one under way, else the next to start', () => {
  const calendar = { events: [{ name: 'A', sessions: [{ name: 'P1', start: '2027-03-12T10:00:00Z', end: '2027-03-12T11:00:00Z' }, { name: 'Race', start: '2027-03-14T15:00:00Z', end: '2027-03-14T17:00:00Z' }] }] };
  const at = (time) => nextSession(calendar, Date.parse(time));
  expect(at('2027-01-01T00:00:00Z')).toMatchObject({ session: { name: 'P1' }, live: false });
  expect(at('2027-03-12T10:30:00Z')).toMatchObject({ session: { name: 'P1' }, live: true });
  expect(at('2027-03-12T11:00:00Z')).toMatchObject({ session: { name: 'Race' }, live: false });
  expect(at('2027-03-14T17:00:00Z')).toBeNull();
  expect(nextSession(null, 0)).toBeNull();
});

test('timeLeft', () => {
  expect(timeLeft(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000 + 999)).toEqual({ days: 2, hours: 3, minutes: 4, seconds: 5 });
  expect(timeLeft(-5)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
});

test('howLong says it in the biggest unit', () => {
  const hour = 3600000;
  expect([50 * hour, 25 * hour, 23.9 * hour, hour, 0.5 * hour, 30000].map(howLong)).toEqual(['2 days', '1 day', '23 hours', '1 hour', '30 minutes', '0 minutes']);
});

test('storiesAbout: whole names only, accents or not', () => {
  const stories = ['Hülkenberg signs again', 'Saudi Arabia keeps its race', 'Audi unveil the car', 'Racing Bulls hire a chef'].map((title) => ({ title, text: '' }));
  expect(storiesAbout(stories, ['Audi', 'Hulkenberg', '']).map((s) => s.title)).toEqual(['Hülkenberg signs again', 'Audi unveil the car']);
  expect(storiesAbout(stories, ['Red Bull'])).toEqual([]);
  expect(storiesAbout(stories, [''])).toEqual([]);
});
