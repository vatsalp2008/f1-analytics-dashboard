/** How the model and simply copying the qualifying order did, race by race and over a season. No drawing here. */
import { callId, isLocked, pointsFor, SCORED } from './calls';

/**
 * A season's races, for the table: [{id, round, short, date, circuitId, status, match, out, called, points}].
 * `match` says how close to the finishing order each came (1 is exact, 0 a guess) and `out` by how many places a driver
 * was out on average: {model, quali}, or null before the race. `points` are what the visitor's call won, beside theirs,
 * once they've seen the score.
 */
export const racesOf = (season, calls) => season.races.map(({ round, short, date, circuitId, status, metrics: m }) => {
  const id = callId(season.season, round);
  const call = calls[id];
  return {
    id, round, short, date, circuitId, status,
    match: m ? { model: m.rho, quali: m.gridRho } : null,
    out: m ? { model: m.mae, quali: m.gridMae } : null,
    called: isLocked(call),
    points: status === 'completed' && call?.step === SCORED ? pointsFor(season, round, call.pick) : null,
  };
});

/** Ways to narrow the table down: [{id, label, keep(race)}] */
export const WAYS = [
  { id: 'beat', label: 'It beat qualifying', keep: ({ match }) => match !== null && match.model > match.quali },
  { id: 'mine', label: 'Your calls', keep: ({ called }) => called },
];

/** The model's closest races first. Those that haven't been run stay at the end. */
export const closestFirst = (races) => [...races].sort((a, b) => (b.match?.model ?? -2) - (a.match?.model ?? -2));

/** How many winners the model named, and how often the quickest in qualifying won. */
function winners(season) {
  const rounds = Object.values(season.drivers).flatMap((d) => d.rounds).filter((r) => String(r.finish) === '1');
  return { model: rounds.filter((r) => r.predicted === 1).length, quali: rounds.filter((r) => r.quali === 1).length };
}

/** A season in a few figures: [{name, model, quali, digits, of, low}], where `low` means less is better. Empty before its first race. */
export function figures(season) {
  const a = season.aggregate;
  if (!a?.races) return [];
  return [
    { name: 'Winners named', ...winners(season), of: a.races },
    { name: 'Podium drivers named', model: a.top3Total, quali: Math.round(a.gridTop3 * a.races), of: a.races * 3 },
    { name: 'Places out, on average', model: a.mae, quali: a.gridMae, digits: 1, low: true },
    { name: 'Match with the result', model: a.rho, quali: a.gridRho, digits: 2 },
    { name: 'Races it was closer in', model: a.modelBeatsGrid, quali: season.races.filter((r) => r.metrics && r.metrics.gridRho > r.metrics.rho).length, of: a.races },
  ];
}

/** Two of these seasons, which start with the latest, to put side by side: this year's and the one before, or after if it's the oldest. A third wouldn't fit on a phone. */
export function sideBySide(seasons, year) {
  const at = Math.max(0, seasons.findIndex((s) => s.year === year));
  const from = Math.max(0, Math.min(at, seasons.length - 2));
  return seasons.slice(from, from + 2);
}

/** Who did better by a figure: 'model', 'quali', or null if there's nothing in it. */
export function better({ model, quali, low = false }) {
  if (model === quali) return null;
  return model > quali !== low ? 'model' : 'quali';
}
