import { describe, expect, it } from 'vitest';
import { paretoFrontier } from '../src/lib/pareto.ts';

const pts = [
  { id: 'a', x: 1, y: 50 },
  { id: 'b', x: 2, y: 60 },
  { id: 'c', x: 3, y: 55 }, // dominated by b
  { id: 'd', x: 10, y: 80 },
  { id: 'e', x: 10, y: 70 }, // same cost, worse
  { id: 'f', x: 0.5, y: 20 },
];

describe('paretoFrontier', () => {
  it('keeps cheapest-for-score points when lower x is better', () => {
    expect(paretoFrontier(pts, 'lower').map((p) => p.id)).toEqual(['f', 'a', 'b', 'd']);
  });
  it('flips when higher x is better', () => {
    expect(paretoFrontier(pts, 'higher').map((p) => p.id)).toEqual(['d']);
  });
  it('ignores non-finite points', () => {
    expect(paretoFrontier([{ x: NaN, y: 100 }, { x: 1, y: 1 }], 'lower')).toHaveLength(1);
  });
});
