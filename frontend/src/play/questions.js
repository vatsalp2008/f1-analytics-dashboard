/** One-tap questions for the title calculator: what if…? Each is answered by a version of the season (see title.js). */
import { championship, changed, moved, OFFICIAL, orderIn, putBack } from './title';

const all = (races, change) => races.reduce((version, race) => changed(version, race, change(race)), OFFICIAL);
const back = (who) => (race) => putBack(race.order, race.out.filter(who));

/** The season if only wins counted, and if only its second half did. */
export const onlyWins = { ...OFFICIAL, wins: true };
export function secondHalf(races) {
  const rounds = [...new Set(races.map((r) => r.round))];
  const first = rounds[Math.floor(rounds.length / 2)];
  return all(races, (race) => (race.round < first ? null : race.order));
}

/**
 * Grands Prix changed one at a time, each time the one that gets there soonest, until `code` is champion, or isn't any
 * more: that's whether it's `wanted`. {version, count}, or null if it never comes to that.
 * `change(order)` is a race's new order, or null where there's nothing to change.
 */
function fewest(races, code, wanted, change) {
  const open = races.filter((race) => !race.sprint && race.teams[code]);
  let version = OFFICIAL;
  for (let count = 1; count <= open.length; count += 1) {
    const ways = open.flatMap((race) => {
      const order = change(orderIn(version, race));
      if (!order) return [];
      const then = changed(version, race, order);
      const { drivers } = championship(races, then);
      const ahead = drivers.find((d) => d.id === code).points - drivers.find((d) => d.id !== code).points;
      return [{ version: then, worth: wanted ? ahead : -ahead, done: (drivers[0].id === code) === wanted }];
    });
    if (!ways.length) return null;
    const best = ways.reduce((a, b) => (b.worth > a.worth ? b : a));
    if (best.done) return { version: best.version, count };
    version = best.version;
  }
  return null;
}

/** The season in which `code` won just enough more races to be champion. Null if winning them all wouldn't do. */
export const enoughWins = (races, code) => fewest(races, code, true, (order) => (order[0] === code ? null : moved(order, code, 0)));

/** The season in which the champion, `code`, retired from just enough races to lose the title. */
export const enoughRetirements = (races, code) => fewest(races, code, false, (order) => (order.includes(code) ? moved(order, code, null) : null));

/**
 * The questions worth asking about a season, for a fan of `driver`: [{id, ask, version, count}], where `ask` goes on from "What if…".
 * Those that wouldn't change a single point are left out. `names` are surnames by code.
 */
export function questionsFor(races, { driver, names }) {
  const official = championship(races);
  const champion = official.drivers[0]?.id;
  if (!champion) return [];
  const matters = ({ version }) => championship(races, version, official).drivers.some(({ id, points }, i) => id !== official.drivers[i].id || points !== official.drivers[i].points);
  const name = names[driver];
  const crown = driver === champion ? enoughRetirements(races, driver) : enoughWins(races, driver);
  return [
    { id: 'finished', ask: `${name} had finished every race`, version: all(races, back((o) => o.code === driver)) },
    crown && { id: driver === champion ? 'lost' : 'won', ask: driver === champion ? `${name} had lost it` : `${name} had won it`, ...crown },
    { id: 'nobody-out', ask: 'everyone had finished every race', version: all(races, back(() => true)) },
    { id: 'wins', ask: 'only wins counted', version: onlyWins },
    { id: 'half', ask: 'only the second half counted', version: secondHalf(races) },
    { id: 'sprints', ask: 'there were no sprints', version: all(races, (race) => (race.sprint ? null : race.order)) },
    { id: 'disqualified', ask: 'nobody had been disqualified', version: all(races, back((o) => o.finish === 'DSQ')) },
  ].filter((q) => q && matters(q));
}
