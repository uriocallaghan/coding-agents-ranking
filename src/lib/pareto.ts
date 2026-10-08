export interface ParetoPoint {
  x: number;
  y: number;
}

/**
 * Returns the points on the Pareto frontier (higher y is always better),
 * sorted by x ascending. `xBetter` says whether a lower x (e.g. price) or a
 * higher x (e.g. speed) is preferable.
 */
export function paretoFrontier<T extends ParetoPoint>(points: T[], xBetter: 'lower' | 'higher'): T[] {
  const valid = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
  // Walk from the best x to the worst; keep a point when it beats every y seen so far.
  const sorted = [...valid].sort((a, b) => (xBetter === 'lower' ? a.x - b.x : b.x - a.x) || b.y - a.y);
  const frontier: T[] = [];
  let bestY = -Infinity;
  for (const p of sorted) {
    if (p.y > bestY) {
      frontier.push(p);
      bestY = p.y;
    }
  }
  return frontier.sort((a, b) => a.x - b.x);
}
