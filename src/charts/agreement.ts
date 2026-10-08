import { scaleLinear } from 'd3-scale';
import { EFFORT_LABEL } from '../lib/effort.ts';
import type { ModelEntry } from '../lib/types.ts';
import type { Metric } from '../state.ts';
import { DURATION, frame, placeLabels } from './common.ts';
import { hideTooltip, modelTooltipHTML, showTooltip } from './tooltip.ts';

interface Pt {
  id: string;
  x: number;
  ci: number | null;
  y: number;
  m: ModelEntry;
}

/** Spearman rank correlation. */
export function spearman(a: number[], b: number[]): number | null {
  const n = a.length;
  if (n < 3) return null;
  const rank = (v: number[]) => {
    const idx = v.map((x, i) => [x, i] as const).sort((p, q) => p[0] - q[0]);
    const r = new Array<number>(n);
    for (let i = 0; i < n; ) {
      let j = i;
      while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++;
      for (let k = i; k <= j; k++) r[idx[k][1]] = (i + j) / 2 + 1;
      i = j + 1;
    }
    return r;
  };
  const ra = rank(a);
  const rb = rank(b);
  const mean = (n + 1) / 2;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    num += (ra[i] - mean) * (rb[i] - mean);
    da += (ra[i] - mean) ** 2;
    db += (rb[i] - mean) ** 2;
  }
  return da && db ? num / Math.sqrt(da * db) : null;
}

/** Benchmark (AA, y) vs. human preference (Arena Code, x), one point per matched variant. */
export function renderAgreement(host: HTMLElement, models: ModelEntry[], yMetric: Metric): { n: number; rho: number | null } {
  const pts: Pt[] = models
    .map((m) => ({ id: m.id, x: m.arenaCode?.score ?? null, ci: m.arenaCode?.ci ?? null, y: yMetric.get(m), m }))
    .filter((p): p is Pt => p.x !== null && p.y !== null);

  const f = frame(host, ['grid', 'fit', 'ci', 'points', 'labels', 'hits', 'axes'], { aspect: 0.5, min: 320, max: 480 });
  const { width, height, m } = f;
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;
  const dur = DURATION();
  for (const l of ['grid', 'fit', 'axes']) f.layer(l).selectAll('*').remove();

  if (pts.length < 2) {
    for (const l of ['ci', 'points', 'labels', 'hits']) f.layer(l).selectAll('*').remove();
    f.layer('axes').append('text').attr('class', 'empty-text').attr('x', width / 2).attr('y', height / 2).attr('text-anchor', 'middle').text('Not enough models appear on both leaderboards for this filter.');
    return { n: pts.length, rho: null };
  }

  const xlo = Math.min(...pts.map((p) => p.x - (p.ci ?? 0)));
  const xhi = Math.max(...pts.map((p) => p.x + (p.ci ?? 0)));
  const x = scaleLinear().domain([xlo - 10, xhi + 10]).nice().range([m.left, m.left + iw]);
  const ys = pts.map((p) => p.y);
  const yp = (Math.max(...ys) - Math.min(...ys)) * 0.12 || 3;
  const y = scaleLinear().domain([Math.min(...ys) - yp, Math.max(...ys) + yp]).nice().range([m.top + ih, m.top]);

  const grid = f.layer('grid');
  grid.selectAll('line.gy').data(y.ticks(5)).join('line').attr('class', 'grid').attr('x1', m.left).attr('x2', m.left + iw).attr('y1', (d) => y(d)).attr('y2', (d) => y(d));
  grid.selectAll('line.gx').data(x.ticks(width < 560 ? 4 : 7)).join('line').attr('class', 'grid grid--x').attr('y1', m.top).attr('y2', m.top + ih).attr('x1', (d) => x(d)).attr('x2', (d) => x(d));
  const axes = f.layer('axes');
  axes.append('line').attr('class', 'axis').attr('x1', m.left).attr('x2', m.left + iw).attr('y1', m.top + ih).attr('y2', m.top + ih);
  axes.selectAll('text.ty').data(y.ticks(5)).join('text').attr('class', 'tick num').attr('x', m.left - 10).attr('y', (d) => y(d) + 4).attr('text-anchor', 'end').text((d) => String(d));
  axes.selectAll('text.tx').data(x.ticks(width < 560 ? 4 : 7)).join('text').attr('class', 'tick num').attr('x', (d) => x(d)).attr('y', m.top + ih + 20).attr('text-anchor', 'middle').text((d) => String(d));
  axes.append('text').attr('class', 'axis-title').attr('x', m.left + iw).attr('y', height - 6).attr('text-anchor', 'end').text('Arena Code score · human preference →');
  axes.append('text').attr('class', 'axis-title').attr('x', m.left).attr('y', 11).text(`${yMetric.label} · benchmark ↑`);

  // Least-squares trend, drawn faintly.
  const n = pts.length;
  const mx = pts.reduce((s, p) => s + p.x, 0) / n;
  const my = pts.reduce((s, p) => s + p.y, 0) / n;
  const sxx = pts.reduce((s, p) => s + (p.x - mx) ** 2, 0);
  if (sxx > 0 && n >= 3) {
    const slope = pts.reduce((s, p) => s + (p.x - mx) * (p.y - my), 0) / sxx;
    const [d0, d1] = x.domain();
    const clampY = (v: number) => Math.max(y.domain()[0], Math.min(y.domain()[1], v));
    f.layer('fit').append('line').attr('class', 'fit-line').attr('x1', x(d0)).attr('x2', x(d1)).attr('y1', y(clampY(my + slope * (d0 - mx)))).attr('y2', y(clampY(my + slope * (d1 - mx))));
  }

  f.layer('ci')
    .selectAll<SVGLineElement, Pt>('line')
    .data(pts.filter((p) => p.ci), (d) => d.id)
    .join('line')
    .attr('class', 'ci-line')
    .transition()
    .duration(dur)
    .attr('x1', (d) => x(d.x - d.ci!))
    .attr('x2', (d) => x(d.x + d.ci!))
    .attr('y1', (d) => y(d.y))
    .attr('y2', (d) => y(d.y));

  f.layer('points')
    .selectAll<SVGCircleElement, Pt>('circle')
    .data(pts, (d) => d.id)
    .join((enter) => enter.append('circle').attr('r', 0).attr('cx', (d) => x(d.x)).attr('cy', (d) => y(d.y)))
    .attr('class', (d) => `pt pt--solid${d.m.isStandard ? ' pt--std' : ''}`)
    .attr('data-id', (d) => d.id)
    .transition()
    .duration(dur)
    .attr('cx', (d) => x(d.x))
    .attr('cy', (d) => y(d.y))
    .attr('r', 5);

  placeLabels(
    f.layer('labels'),
    [...pts].sort((a, b) => b.y + b.x / 20 - (a.y + a.x / 20)).map((p) => ({ key: p.id, x: x(p.x), y: y(p.y), text: p.m.onlyVariant ? p.m.family : `${p.m.family} · ${EFFORT_LABEL[p.m.effort]}`, datum: p })),
    { x: m.left, y: m.top, w: iw, h: ih },
    pts.map((p) => ({ x: x(p.x) - 5, y: y(p.y) - 5, w: 10, h: 10 })),
  );

  const svgNode = f.svg.node()!;
  f.layer('hits')
    .selectAll<SVGCircleElement, Pt>('circle')
    .data(pts, (d) => d.id)
    .join('circle')
    .attr('class', 'hit')
    .attr('cx', (d) => x(d.x))
    .attr('cy', (d) => y(d.y))
    .attr('r', 12)
    .on('pointerenter pointermove', (e: PointerEvent, d) => {
      svgNode.querySelector(`circle.pt[data-id="${CSS.escape(d.id)}"]`)?.classList.add('is-hover');
      showTooltip(modelTooltipHTML(d.m, 'arenaCode'), e.clientX, e.clientY);
    })
    .on('pointerleave', () => {
      svgNode.querySelectorAll('.is-hover').forEach((el) => el.classList.remove('is-hover'));
      hideTooltip();
    });

  return { n, rho: spearman(pts.map((p) => p.x), pts.map((p) => p.y)) };
}
