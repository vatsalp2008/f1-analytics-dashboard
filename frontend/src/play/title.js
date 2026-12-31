/**
 * The drivers' championship, recounted. Grand Prix points come from season.json's
 * drivers and sprint points from its `sprints`; together they make the official table.
 */
export const SCENARIOS = [
  { id: 'official', label: 'Official' },
  { id: 'nosprints', label: 'No sprints' },
  { id: 'secondhalf', label: '2nd half' },
];

/** Which rounds count, and whether their sprints do. */
function rules(season, scenario) {
  const raced = season.races.filter((r) => r.status === 'completed').map((r) => r.round);
  const half = raced[Math.floor(raced.length / 2)] ?? 0;
  return { counts: (round) => scenario !== 'secondhalf' || round >= half, sprints: scenario !== 'nosprints' };
}

/** [{code, points}] from first to last. Level on points, the most wins comes first, then the most seconds, and so on. */
export function championship(season, scenario = 'official') {
  const { counts, sprints } = rules(season, scenario);
  const rows = Object.entries(season.drivers).map(([code, d]) => {
    const rounds = d.rounds.filter((r) => counts(r.round));
    const places = [];
    for (const r of rounds) if (/^\d+$/.test(r.finish)) places[r.finish] = (places[r.finish] ?? 0) + 1;
    let points = rounds.reduce((sum, r) => sum + r.points, 0);
    if (sprints) for (const [round, scored] of Object.entries(season.sprints ?? {})) if (counts(Number(round))) points += scored[code] ?? 0;
    return { code, points, places };
  });
  const countback = (a, b) => {
    for (let place = 1; place < 30; place += 1) {
      const more = (b.places[place] ?? 0) - (a.places[place] ?? 0);
      if (more) return more;
    }
    return 0;
  };
  return rows.sort((a, b) => b.points - a.points || countback(a, b)).map(({ code, points }) => ({ code, points }));
}
