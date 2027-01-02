import { readData, readTable } from '../testing/data';
import { championship, changed, entered, fromSearch, homeOf, isOfficial, letGo, moved, movesTo, OFFICIAL, orderIn, putBack, racesOf, sameVersion, settledAfter, toSearch, withMoves } from './title';

/** A season of Grands Prix, each given as its finishing order, then "|" and who stopped with the place they had: 'AAA BBB | CCC1'. */
function seasonOf(list, { sprints = {}, teams = {} } = {}) {
  const points = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
  const drivers = {};
  list.forEach((text, i) => {
    const [finished, stopped = ''] = text.split('|').map((side) => side.trim().split(' ').filter(Boolean));
    const add = (code, round) => (drivers[code] ??= { team: teams[code] ?? code[0], rounds: [] }).rounds.push({ round: i + 1, ...round });
    finished.forEach((code, n) => add(code, { finish: String(n + 1), points: points[n] ?? 0 }));
    for (const out of stopped || []) add(out.slice(0, 3), { finish: 'DNF', points: 0, was: Number(out.slice(3)) });
  });
  return { races: list.map((_, i) => ({ round: i + 1, short: `Race ${i + 1}`, circuitId: 'x', status: 'completed' })), drivers, sprints };
}
const table = (rows) => rows.map((r) => [r.id, r.points]);

describe.each(readData('seasons.json').seasons.map((s) => s.season))('the %i season', (year) => {
  const season = readData(`${year}/season.json`);
  const official = readTable(year);
  const races = racesOf(season);

  it.skipIf(!official)('is the official one until something changes: every place, point and win, for drivers and teams', () => {
    const counted = races.filter((r) => r.round <= official.round); // results can be out before the table is
    const like = { drivers: official.drivers.map((d) => ({ id: d.code })), teams: official.teams.map((t) => ({ id: t.team })) }; // no rule puts one of two who are level on everything first
    const { drivers, teams } = championship(counted, OFFICIAL, like);
    expect(new Set(championship(counted).drivers.map((d) => d.id))).toEqual(new Set(official.drivers.map((d) => d.code)));
    expect(drivers.map(({ id, points, wins }, i) => [i + 1, id, points, wins])).toEqual(official.drivers.map((d) => [d.pos, d.code, d.points, d.wins]));
    expect(teams.map(({ id, points, wins }, i) => [i + 1, id, points, wins])).toEqual(official.teams.map((t) => [t.pos, t.team, t.points, t.wins]));
  });

  it('has everyone who took part in each race, once', () => {
    for (const race of races) {
      const there = [...race.order, ...race.out.map((o) => o.code)];
      expect(new Set(there).size).toBe(there.length);
      expect(there.length).toBeGreaterThanOrEqual(19);
      expect(Object.keys(race.teams)).toEqual(expect.arrayContaining(there));
      expect(race.points.length).toBe(race.sprint ? 8 : 10);
    }
    for (const { round, hasSprint, status } of season.races) {
      const ids = races.filter((r) => r.round === round).map((r) => r.id);
      if (status === 'completed') expect(ids).toEqual(hasSprint ? [`${round}s`, `${round}`] : [`${round}`]);
      else expect(ids).toEqual(ids.length ? [`${round}s`] : []); // on a Saturday, the sprint
    }
  });

  it('shares a version as a link, and reads it back', () => {
    let version = { ...OFFICIAL, wins: true };
    for (const [i, race] of races.entries()) {
      if (i % 3 === 0) version = changed(version, race, null);
      if (i % 3 === 1) version = changed(version, race, putBack(race.order, race.out));
      if (i % 3 === 2) version = changed(version, race, moved(moved(race.order, race.order[7], 0), race.order[0], i % 2 ? null : 5));
    }
    const link = toSearch(version, races).toString();
    expect(link).toMatch(/^[\w.=&]+$/); // nothing a chat would turn into something else
    expect(sameVersion(fromSearch(new URLSearchParams(link), races), version)).toBe(true);
  });
});

test('a sprint counts as soon as it has been run, before its Grand Prix', () => {
  const season = seasonOf(['AAA BBB CCC', 'BBB AAA CCC'], { sprints: { 2: { order: ['CCC', 'AAA', 'BBB'], points: [8, 7, 6], out: [] } } });
  const saturday = { ...season, races: season.races.map((r) => ({ ...r, status: r.round === 2 ? 'predicted' : r.status })) };
  for (const d of Object.values(saturday.drivers)) d.rounds = d.rounds.filter((r) => r.round === 1);
  const races = racesOf(saturday);
  expect(races.map((r) => r.id)).toEqual(['1', '2s']);
  expect(table(championship(races).drivers)).toEqual([['AAA', 32], ['BBB', 24], ['CCC', 23]]);
});

test('what the disqualifications of Las Vegas 2025 cost McLaren', () => {
  const races = racesOf(readData('2025/season.json'));
  const vegas = races.find((r) => r.short === 'Las Vegas GP');
  expect(vegas.out.filter((o) => o.finish === 'DSQ')).toEqual([{ code: 'NOR', finish: 'DSQ', was: 2 }, { code: 'PIA', finish: 'DSQ', was: 4 }]);
  const back = putBack(vegas.order, vegas.out.filter((o) => o.finish === 'DSQ'));
  expect(back.slice(0, 5)).toEqual(['VER', 'NOR', 'RUS', 'PIA', 'ANT']);
  const { drivers, teams } = championship(races, changed(OFFICIAL, vegas, back));
  expect(table(drivers).slice(0, 3)).toEqual([['NOR', 441], ['VER', 421], ['PIA', 422]].sort((a, b) => b[1] - a[1]));
  expect(teams[0]).toMatchObject({ id: 'McLaren', points: 833 + 18 + 12 });
});

describe('championship', () => {
  it('puts the better results first when the points are level', () => {
    const { drivers } = championship(racesOf(seasonOf(['BBB AAA CCC', 'DDD EEE AAA CCC FFF BBB'])));
    expect(table(drivers).slice(0, 2)).toEqual([['BBB', 33], ['AAA', 33]]);
  });

  it('leaves those who are level on everything in the order they had', () => {
    const races = racesOf(seasonOf(['AAA BBB CCC', 'CCC BBB AAA']));
    const nothing = { races: { 1: null, 2: null } };
    const ids = ({ drivers }) => drivers.map(({ id }) => id);
    expect(ids(championship(races, OFFICIAL))).toEqual(['AAA', 'CCC', 'BBB']);
    expect(ids(championship(races, nothing, championship(races)))).toEqual(['AAA', 'CCC', 'BBB']);
    expect(ids(championship(races, nothing, { drivers: [{ id: 'BBB' }, { id: 'CCC' }, { id: 'AAA' }], teams: [] }))).toEqual(['BBB', 'CCC', 'AAA']);
  });

  it('gives a team what its drivers scored for it, not for anyone else', () => {
    const season = seasonOf(['AAA BBB', 'BBB AAA'], { teams: { AAA: 'Red', BBB: 'Blue' } });
    season.drivers.AAA.rounds[0].team = 'Green';
    expect(table(championship(racesOf(season)).teams)).toEqual([['Blue', 43], ['Green', 25], ['Red', 18]]);
  });

  it('counts sprints for points, but not as wins', () => {
    const season = seasonOf(['AAA BBB', 'BBB AAA'], { sprints: { 2: { order: ['AAA', 'BBB'], points: [8, 7], out: [] } } });
    const races = racesOf(season);
    expect(races.map((r) => r.id)).toEqual(['1', '2s', '2']);
    expect(championship(races).drivers).toEqual([{ id: 'AAA', points: 51, wins: 1, after: [25, 51] }, { id: 'BBB', points: 50, wins: 1, after: [18, 50] }]);
    expect(table(championship(races, changed(OFFICIAL, races[1], null)).drivers)).toEqual([['AAA', 43], ['BBB', 43]]);
  });

  it('can count wins and nothing else', () => {
    const races = racesOf(seasonOf(['AAA BBB', 'BBB AAA', 'BBB CCC AAA'], { sprints: { 2: { order: ['AAA', 'BBB'], points: [8, 7], out: [] } } }));
    expect(table(championship(races, { ...OFFICIAL, wins: true }).drivers)).toEqual([['BBB', 2], ['AAA', 1], ['CCC', 0]]);
  });
});

describe('changing a race', () => {
  const race = racesOf(seasonOf(['AAA BBB CCC DDD | EEE2 FFF1 GGG9']))[0];

  it('moves one driver, and everyone in between makes room', () => {
    expect(moved(race.order, 'DDD', 1)).toEqual(['AAA', 'DDD', 'BBB', 'CCC']);
    expect(moved(race.order, 'AAA', 2)).toEqual(['BBB', 'CCC', 'AAA', 'DDD']);
    expect(moved(race.order, 'BBB', null)).toEqual(['AAA', 'CCC', 'DDD']);
    expect(moved(race.order, 'EEE', 40)).toEqual([...race.order, 'EEE']);
  });

  it('puts everyone who stopped back in the place they had', () => {
    expect(putBack(race.order, race.out)).toEqual(['FFF', 'EEE', 'AAA', 'BBB', 'CCC', 'DDD', 'GGG']);
  });

  it('knows everyone in it, and where each goes back to', () => {
    expect(entered(race)).toEqual(['AAA', 'BBB', 'CCC', 'DDD', 'FFF', 'EEE', 'GGG']);
    expect(homeOf(race, 'CCC')).toBe(3);
    expect(homeOf(race, 'EEE')).toBe(2);
  });

  it('puts someone down in any place up to the last, and out of the race past it', () => {
    expect(letGo(race.order, 'AAA', 2)).toEqual(['BBB', 'CCC', 'AAA', 'DDD']);
    expect(letGo(race.order, 'AAA', 3)).toEqual(['BBB', 'CCC', 'DDD', 'AAA']);
    expect(letGo(race.order, 'AAA', 4)).toEqual(['BBB', 'CCC', 'DDD']);
    expect(letGo(race.order, 'EEE', 4)).toEqual(['AAA', 'BBB', 'CCC', 'DDD', 'EEE']);
    expect(letGo(race.order, 'EEE', 5)).toEqual(race.order);
    expect(letGo(race.order, 'AAA', null)).toBe(race.order);
  });

  it('forgets a change that has been undone', () => {
    const version = changed(OFFICIAL, race, moved(race.order, 'DDD', 0));
    expect(orderIn(version, race)[0]).toBe('DDD');
    expect(isOfficial(version)).toBe(false);
    expect(isOfficial(changed(version, race, race.order))).toBe(true);
    expect(orderIn(changed(version, race, null), race)).toBeNull();
  });

  it('says it in as few moves as it takes', () => {
    expect(movesTo('ABCDEFG'.split(''), 'GABCDEF'.split(''))).toEqual([['G', 1]]);
    expect(movesTo('ABCDEFG'.split(''), 'BCDEAG'.split(''))).toEqual([['F', 0], ['A', 5]]);
    expect(movesTo('ABC'.split(''), 'AXBC'.split(''))).toEqual([['X', 2]]);
  });

  it('gets any order back from its moves', () => {
    const everyone = 'ABCDEFGHIJKLMNOPQRSTUV'.split('');
    let seed = 7;
    const dice = (n) => { seed = (seed * 16807) % 2147483647; return seed % n; };
    for (let i = 0; i < 300; i += 1) {
      const order = everyone.slice(0, 15 + dice(7));
      let next = [...order];
      for (let k = dice(6); k >= 0; k -= 1) next = moved(next, everyone[dice(22)], dice(4) ? dice(next.length) : null);
      expect(withMoves(order, movesTo(order, next))).toEqual(next);
    }
  });
});

describe('a link', () => {
  const races = racesOf(seasonOf(['AAA BBB CCC | DDD2', 'BBB AAA CCC DDD']));
  const read = (text) => fromSearch(new URLSearchParams(text), races);

  it('is short, and says what was done', () => {
    const version = { ...changed(changed(OFFICIAL, races[0], ['AAA', 'DDD', 'BBB', 'CCC']), races[1], null), wins: true };
    expect(toSearch(version, races).toString()).toBe('1=DDD2&2=off&count=wins');
  });

  it.each(['', '1=', '1=nonsense', '1=ZZZ1', '1=AAA1.BBB2', '9=AAA3', 'count=toString', 'count=', '1=AAA', '1=aaa3', '2s=off'])('that makes no sense changes nothing: %s', (text) => {
    expect(isOfficial(read(text))).toBe(true);
  });

  it('keeps what does make sense', () => {
    expect(read('1=CCC1.ZZZ2&2=off&7=off').races).toEqual({ 1: ['CCC', 'AAA', 'BBB'], 2: null });
    expect(read('1=AAA99').races).toEqual({ 1: ['BBB', 'CCC', 'AAA'] });
  });
});

describe('settledAfter', () => {
  const settled = (list, version = OFFICIAL, options) => {
    const races = racesOf(seasonOf(list, options));
    return settledAfter(races, version, championship(races, version));
  };
  it('is the weekend after which the champion can’t be caught', () => {
    expect(settled(['AAA BBB', 'AAA BBB', 'AAA BBB', 'BBB AAA'])).toBe(3); // 21 ahead with 25 to come
    expect(settled(['AAA BBB', 'AAA BBB', 'AAA CCC BBB', 'AAA BBB', 'BBB AAA'])).toBe(3);
    expect(settled(['AAA BBB', 'BBB AAA'])).toBe(1);
  });
  it('knows that more wins settle it when the points could still be level', () => {
    expect(settled(['AAA CCC DDD EEE BBB', 'AAA FFF BBB', 'BBB GGG'])).toBe(1); // 50 to 25, but two wins to none
    expect(settled(['AAA CCC DDD EEE BBB', 'BBB AAA', 'AAA GGG | BBB2'])).toBe(2);
    expect(settled(['AAA | BBB2', 'CCC DDD | AAA3 BBB4'])).toBe(1); // 25 to nothing, but it could have been a win each
  });
  it('doesn’t wait for a race that doesn’t count', () => {
    const races = racesOf(seasonOf(['AAA BBB', 'AAA BBB']));
    const version = changed(OFFICIAL, races[1], null);
    expect(settledAfter(races, version, championship(races, version))).toBe(0);
  });
});
