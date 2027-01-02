/** What the title calculator says, in the words that go after someone's name. */
import { count } from '../utils/format';

/** By how much the first of a table leads the second: "by 4 points", or how they're told apart when that's nothing. */
export function margin([first, second], { wins }, names) {
  if (wins && first.points > second.points) return `with ${count(first.points, 'win')} to ${second.points}`;
  if (first.points > second.points) return `by ${count(first.points - second.points, 'point')}`;
  const level = `level with ${names[second.id]}`;
  if (wins) return `${level} on ${count(first.points, 'win')} but with better results elsewhere`;
  return `${level} on points but with ${first.wins > second.wins ? 'more wins' : 'better results'}`;
}

/**
 * Who is champion in this version of a season, and what really happened: {who, text, brief}, where the text goes after
 * their name, and `brief` is for where there's little room. The drivers' table is as it is `now` and as it was
 * `official`ly, and `took` says what it took, if that isn't clear: "with 4 more wins". Nobody is champion if nothing
 * counts: then `who` is null.
 */
export function verdict({ year, over, version, now, official, names, took }) {
  const [champion, real] = [now[0], official[0]];
  if (!champion?.points) return { who: null, text: `would be champion: no race counts any more. In fact it was ${names[real.id]}.`, brief: 'No race counts' };
  const prize = over ? `the ${year} title` : `the ${year} championship`;
  const same = now === official;
  const by = margin(now, version, names);
  const told = { who: champion.id, brief: `${over ? 'Champion' : 'Leads'}, ${by}` };
  if (same) return { ...told, text: `${over ? 'won' : 'leads'} ${prize} ${by}.` };
  const how = took ? `${by}, ${took}` : by;
  if (champion.id !== real.id) {
    const fact = `In fact it ${over ? 'was' : 'is'} ${names[real.id]}, ${margin(official, {}, names)}.`;
    return { ...told, text: `would ${over ? 'have won' : 'lead'} ${prize} ${how}. ${fact.replace(/ points?\.$/, '.')}` };
  }
  const was = official[0].points - official[1].points;
  const instead = !version.wins && now[0].points - now[1].points !== was && was ? ` instead of ${was}` : '';
  return { ...told, text: `would still ${over ? 'have won' : 'lead'} ${prize} ${how}${instead}.` };
}

/** What a one-tap question took to come true, for the sentence above, or undefined. `driver` is whose question it is. */
export const tookFor = ({ id, count: times } = {}, name) => ({
  won: `with ${times} more ${times === 1 ? 'win' : 'wins'}`,
  lost: `had ${name} retired from ${times} more ${times === 1 ? 'race' : 'races'}`,
}[id]);
