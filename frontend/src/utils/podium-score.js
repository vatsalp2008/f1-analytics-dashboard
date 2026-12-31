/**
 * Podium scoring shared by the race page and the landing teaser.
 * 3 points for a driver in the exact podium place, 1 for the right driver in
 * the wrong podium place, 0 otherwise. Max 9 per race.
 */

/** @returns {'exact'|'podium'|null} how one picked driver scored */
export function pickOutcome(driver, pickIndex, actualTop3) {
  const at = actualTop3.indexOf(driver);
  if (at === -1) return null;
  return at === pickIndex ? 'exact' : 'podium';
}

/** Total points for a 3-driver pick against the real top three. */
export function podiumScore(pick, actualTop3) {
  return pick.slice(0, 3).reduce((sum, driver, i) => {
    const outcome = pickOutcome(driver, i, actualTop3);
    return sum + (outcome === 'exact' ? 3 : outcome === 'podium' ? 1 : 0);
  }, 0);
}

/** Per-driver breakdown, e.g. [{driver:'LEC', place:1, outcome:'podium', points:1}, …]. */
export function podiumBreakdown(pick, actualTop3) {
  return pick.slice(0, 3).map((driver, i) => {
    const outcome = pickOutcome(driver, i, actualTop3);
    return { driver, place: i + 1, outcome, points: outcome === 'exact' ? 3 : outcome === 'podium' ? 1 : 0 };
  });
}

/** The real top three from an exported race classification (classified finishers only). */
export function actualTop3(result) {
  return result.filter((r) => /^\d+$/.test(r.finish)).sort((a, b) => Number(a.finish) - Number(b.finish)).slice(0, 3).map((r) => r.code);
}
