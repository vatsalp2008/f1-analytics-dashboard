/** What the dashboard says about a driver, a race weekend and a moment, worked out from the site's data. */
import { callId, isLocked } from '../predict/calls';
import { count, ordinal } from '../utils/format';

const placed = (finish) => /^\d+$/.test(String(finish ?? ''));

/** The last few results, oldest first: [{round, race, finish}] */
export function lastResults(season, code, most = 5) {
  const names = Object.fromEntries(season.races.map((r) => [r.round, r.name]));
  return (season.drivers[code]?.rounds ?? []).slice(-most).map((r) => ({ round: r.round, race: names[r.round], finish: r.finish }));
}

/**
 * How a driver compares with their team-mate: {mate, quali: [mine, theirs], race: [mine, theirs]}.
 * Only the races they did for the same team count, against whoever shared the most of them.
 * Retiring counts as finishing behind a team-mate who didn't.
 */
export function againstMate(season, code) {
  const mine = season.drivers[code];
  if (!mine) return null;
  const teamAt = (d, r) => r.team ?? d.team;
  let best = null;
  for (const [mate, d] of Object.entries(season.drivers)) {
    if (mate === code) continue;
    const shared = mine.rounds.flatMap((r) => {
      const other = d.rounds.find((o) => o.round === r.round);
      return other && teamAt(mine, r) === teamAt(d, other) ? [[r, other]] : [];
    });
    if (shared.length > (best?.shared.length ?? 0)) best = { mate, shared };
  }
  if (!best) return null;
  const score = (ahead) => [best.shared.filter(([a, b]) => ahead(a, b)).length, best.shared.filter(([a, b]) => ahead(b, a)).length];
  return {
    mate: best.mate,
    quali: score((a, b) => a.quali && b.quali && a.quali < b.quali),
    race: score((a, b) => placed(a.finish) && (!placed(b.finish) || Number(a.finish) < Number(b.finish))),
  };
}

/**
 * The race on the podium tile, and where the visitor stands with it. First the next one, if its qualifying is over and
 * they haven't called it ('next'). Then one they did call and haven't seen the score of: `unseen`, from tally(), lists those
 * ('run'), or the next again, until it has been run ('called'). Otherwise a different finished race each day, from those
 * not called yet ('open').
 */
export function raceToCall(season, next, calls, unseen, day) {
  const called = (year, round) => isLocked(calls[callId(year, round)]);
  const said = next && called(next.season, next.round);
  if (next && !said) return { season: next.season, round: next.round, state: 'next' };
  if (unseen.length) return { season: unseen[0].season, round: unseen[0].round, state: 'run' };
  if (said) return { season: next.season, round: next.round, state: 'called' };
  const done = season.races.filter((r) => r.status === 'completed');
  const open = done.filter((r) => !called(season.season, r.round));
  const from = open.length ? open : done;
  if (!from.length) return null;
  const number = Math.floor(Date.parse(`${day}T00:00:00Z`) / 86400000);
  return { season: season.season, round: from[(number * 5) % from.length].round, state: 'open' };
}

/** "Passed Russell for the lead", "Gained 7 places on lap one", "Won the race". `name` turns a code into a surname. */
export function momentText({ kind, other, pos, gained }, name) {
  if (kind === 'win') return 'Won the race';
  if (kind === 'start') return `Gained ${gained} places on lap one`;
  return `Passed ${name(other)} for ${pos === 1 ? 'the lead' : ordinal(pos)}`;
}

/** The session under way or next up: {event, session, live}, or null once the calendar has run out. */
export function nextSession(calendar, now) {
  for (const event of calendar?.events ?? []) {
    for (const session of event.sessions) {
      if (Date.parse(session.end) > now) return { event, session, live: Date.parse(session.start) <= now };
    }
  }
  return null;
}

/** Milliseconds as whole days, hours, minutes and seconds. */
export function timeLeft(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return { days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60 };
}

/** The biggest unit of that, in words: "3 days", "1 hour". */
export function howLong(ms) {
  const { days, hours, minutes } = timeLeft(ms);
  if (days) return count(days, 'day');
  return hours ? count(hours, 'hour') : count(minutes, 'minute');
}

const simple = (text) => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/** The stories that mention any of these names, as whole words and whatever their accents. */
export function storiesAbout(stories, names) {
  const words = names.map((n) => simple(n).replace(/[^\w\s]/g, '\\$&')).filter(Boolean);
  if (!words.length) return [];
  const mention = new RegExp(`\\b(?:${words.join('|')})\\b`);
  return stories.filter((s) => mention.test(simple(`${s.title} ${s.text}`)));
}
