import { scaleLinear, scaleLog } from 'd3-scale';
import { area, curveStepAfter, curveStepBefore, line } from 'd3-shape';
import { EFFORT_LABEL, effortRank } from '../lib/effort.ts';
import { paretoFrontier } from '../lib/pareto.ts';
import type { ModelEntry } from '../lib/types.ts';
import type { Metric, XKey } from '../state.ts';
import { DURATION, frame, placeLabels } from './common.ts';
import { hideTooltip, modelTooltipHTML, showTooltip } from './tooltip.ts';

interface Pt {
  id: string;
  x: number;
  y: number;
  m: ModelEntry;
  onFrontier: boolean;
}

const X: Record<XKey, { label: string; get: (m: ModelEntry) => number | null; better: 'lower' | 'higher'; log: boolean; fmt: (v: number) => string }> = {
  price: { label: 'Price · USD per 1M tokens (3:1 blended, log scale)', get: (m) => m.aa?.priceBlended ?? null, better: 'lower', log: true, fmt: (v) => (v < 1 ? `$${+v.toFixed(2)}` : `$${+v.toFixed(0)}`) },
  speed: { label: 'Output speed · tokens per second', get: (m) => m.aa?.speed ?? null, better: 'higher', log: false, fmt: (v) => `${Math.round(v)}` },
};

const LOG_TICKS = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100, 200];

export function renderFrontier(host: HTMLElement, models: ModelEntry[], metric: Metric, xKey: XKey, opts: { allEfforts: boolean }): { frontier: ModelEntry[]; count: number } {
  const xd = X[xKey];
  const pts: Pt[] = models
    .map((m) => ({ id: m.id, x: xd.get(m), y: metric.get(m), m, onFrontier: false }))
    .filter((p): p is Pt => p.x !== null && p.y !== null && p.x > 0);
  const front = paretoFrontier(pts, xd.better);
  for (const p of front) p.onFrontier = true;

  const f = frame(host, ['grid', 'area', 'families', 'frontier', 'points', 'labels', 'hits', 'axes'], { aspect: 0.56, min: 340, max: 560 });
  const { width, height, m } = f;
  const iw = width - m.left - m.right;
  const ih = height - m.top - m.bottom;
  const dur = DURATION();

  if (pts.length === 0) {
    for (const l of ['grid', 'area', 'families', 'frontier', 'points', 'labels', 'hits', 'axes']) f.layer(l).selectAll('*').remove();
    f.layer('axes').append('text').attr('class', 'empty-text').attr('x', width / 2).attr('y', height / 2).attr('text-anchor', 'middle').text(`No models have both ${metric.label} and ${xKey} data for this filter.`);
    return { frontier: [], count: 0 };
  }

  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const [xmin, xmax] = [Math.min(...xs), Math.max(...xs)];
  const x = xd.log
    ? scaleLog().domain([xmin / 1.4, xmax * 1.4]).range([m.left, m.left + iw])
    : scaleLinear().domain([Math.max(0, xmin - (xmax - xmin) * 0.06), xmax + (xmax - xmin) * 0.06]).nice().range([m.left, m.left + iw]);
  const ypad = (Math.max(...ys) - Math.min(...ys)) * 0.08 || 5;
  let ylo = Math.min(...ys) - ypad;
  // Bounded indexes never go below zero; don't invent a negative axis.
  if (metric.zeroBased && Math.min(...ys) >= 0) ylo = Math.max(0, ylo);
  const y = scaleLinear().domain([ylo, Math.max(...ys) + ypad]).nice().range([m.top + ih, m.top]);

  // Grid + axes
  const narrow = width < 560;
  const logTicks = narrow ? LOG_TICKS.filter((t) => /^1/.test(String(t).replace(/^0\.0*/, ''))) : LOG_TICKS;
  const xticks = xd.log ? logTicks.filter((t) => t >= x.domain()[0] && t <= x.domain()[1]) : (x as ReturnType<typeof scaleLinear>).ticks(narrow ? 4 : 7);
  const yticks = y.ticks(6);
  const grid = f.layer('grid');
  grid.selectAll('*').remove();
  grid.selectAll('line.gy').data(yticks).join('line').attr('class', 'grid').attr('x1', m.left).attr('x2', m.left + iw).attr('y1', (d) => y(d)).attr('y2', (d) => y(d));
  grid.selectAll('line.gx').data(xticks).join('line').attr('class', 'grid grid--x').attr('y1', m.top).attr('y2', m.top + ih).attr('x1', (d) => x(d)).attr('x2', (d) => x(d));
  const axes = f.layer('axes');
  axes.selectAll('*').remove();
  axes.append('line').attr('class', 'axis').attr('x1', m.left).attr('x2', m.left + iw).attr('y1', m.top + ih).attr('y2', m.top + ih);
  axes.selectAll('text.ty').data(yticks).join('text').attr('class', 'tick num').attr('x', m.left - 10).attr('y', (d) => y(d) + 4).attr('text-anchor', 'end').text((d) => metric.fmt(d).replace(/\.0(%?)$/, '$1'));
  axes.selectAll('text.tx').data(xticks).join('text').attr('class', 'tick num').attr('x', (d) => x(d)).attr('y', m.top + ih + 20).attr('text-anchor', 'middle').text((d) => xd.fmt(d));
  axes.append('text').attr('class', 'axis-title').attr('x', m.left + iw).attr('y', height - 6).attr('text-anchor', 'end').text(xd.label);
  axes.append('text').attr('class', 'axis-title').attr('x', m.left).attr('y', 11).text(`${metric.label} ↑`);

  // Frontier staircase: best score reachable at each cost (or speed).
  const fp = [...front].sort((a, b) => a.x - b.x);
  const [r0, r1] = x.range();
  const steps: [number, number][] =
    xd.better === 'lower' ? [...fp.map((p) => [x(p.x), y(p.y)] as [number, number]), [r1, y(fp[fp.length - 1].y)]] : [[r0, y(fp[0].y)], ...fp.map((p) => [x(p.x), y(p.y)] as [number, number])];
  const curve = xd.better === 'lower' ? curveStepAfter : curveStepBefore;
  const floor = m.top + ih;
  f.layer('area').selectAll('path').data([steps]).join('path').attr('class', 'frontier-area').transition().duration(dur).attr('d', area<[number, number]>().x((d) => d[0]).y0(floor).y1((d) => d[1]).curve(curve));
  f.layer('frontier').selectAll('path').data([steps]).join('path').attr('class', 'frontier-line').transition().duration(dur).attr('d', line<[number, number]>().x((d) => d[0]).y((d) => d[1]).curve(curve));

  // Same family across effort levels (All efforts mode).
  const fams = new Map<string, Pt[]>();
  if (opts.allEfforts) for (const p of pts) fams.set(p.m.familyKey, [...(fams.get(p.m.familyKey) ?? []), p]);
  const famLines = [...fams.values()].filter((g) => g.length > 1).map((g) => g.sort((a, b) => effortRank(a.m.effort) - effortRank(b.m.effort)));
  f.layer('families')
    .selectAll<SVGPathElement, Pt[]>('path')
    .data(famLines, (g) => g[0].m.familyKey)
    .join('path')
    .attr('class', 'family-line')
    .attr('data-family', (g) => g[0].m.familyKey)
    .transition()
    .duration(dur)
    .attr('d', (g) => line<Pt>().x((p) => x(p.x)).y((p) => y(p.y))(g));

  // Points (keyed so they glide between states)
  const sorted = [...pts].sort((a, b) => Number(a.onFrontier) - Number(b.onFrontier));
  f.layer('points')
    .selectAll<SVGCircleElement, Pt>('circle')
    .data(sorted, (d) => d.id)
    .join(
      (enter) => enter.append('circle').attr('r', 0).attr('cx', (d) => x(d.x)).attr('cy', (d) => y(d.y)),
      (update) => update,
      (exit) => exit.transition().duration(dur / 2).attr('r', 0).remove(),
    )
    .attr('class', (d) => `pt${d.onFrontier ? ' pt--front' : ''}${d.m.isStandard && opts.allEfforts ? ' pt--std' : ''}`)
    .attr('data-id', (d) => d.id)
    .raise()
    .transition()
    .duration(dur)
    .attr('cx', (d) => x(d.x))
    .attr('cy', (d) => y(d.y))
    .attr('r', (d) => (d.onFrontier ? 5.5 : 4));

  // Direct labels: the frontier first, then the top scorers if there's room.
  const labelText = (p: Pt) => (opts.allEfforts && !p.m.onlyVariant ? `${p.m.family} · ${EFFORT_LABEL[p.m.effort]}` : p.m.family);
  const extra = [...pts].filter((p) => !p.onFrontier).sort((a, b) => b.y - a.y).slice(0, 4);
  const pointBoxes = pts.map((p) => ({ x: x(p.x) - 4, y: y(p.y) - 4, w: 8, h: 8 }));
  // Keep labels off the frontier staircase too.
  const lineBoxes = steps.slice(1).flatMap(([bx, by], i) => {
    const [ax, ay] = steps[i];
    const corner = xd.better === 'lower' ? [bx, ay] : [ax, by];
    const seg = (x1: number, y1: number, x2: number, y2: number) => ({ x: Math.min(x1, x2) - 2, y: Math.min(y1, y2) - 2, w: Math.abs(x2 - x1) + 4, h: Math.abs(y2 - y1) + 4 });
    return [seg(ax, ay, corner[0], corner[1]), seg(corner[0], corner[1], bx, by)];
  });
  placeLabels(
    f.layer('labels'),
    [...[...front].sort((a, b) => b.y - a.y).map((p) => ({ key: p.id, x: x(p.x), y: y(p.y), text: labelText(p), datum: p, strong: true })), ...extra.map((p) => ({ key: p.id, x: x(p.x), y: y(p.y), text: labelText(p), datum: p }))],
    { x: m.left, y: m.top, w: iw, h: ih },
    [...pointBoxes, ...lineBoxes],
  );
  f.layer('labels').attr('opacity', 0).transition().delay(dur * 0.6).duration(250).attr('opacity', 1);

  // Hit targets larger than the marks.
  const svgNode = f.svg.node()!;
  f.layer('hits')
    .selectAll<SVGCircleElement, Pt>('circle')
    .data(sorted, (d) => d.id)
    .join('circle')
    .attr('class', 'hit')
    .attr('cx', (d) => x(d.x))
    .attr('cy', (d) => y(d.y))
    .attr('r', 11)
    .on('pointerenter', (e: PointerEvent, d) => {
      svgNode.querySelector(`circle.pt[data-id="${CSS.escape(d.id)}"]`)?.classList.add('is-hover');
      svgNode.querySelector(`path.family-line[data-family="${CSS.escape(d.m.familyKey)}"]`)?.classList.add('is-hover');
      showTooltip(modelTooltipHTML(d.m, metric.key), e.clientX, e.clientY);
    })
    .on('pointermove', (e: PointerEvent, d) => showTooltip(modelTooltipHTML(d.m, metric.key), e.clientX, e.clientY))
    .on('pointerleave', () => {
      svgNode.querySelectorAll('.is-hover').forEach((n) => n.classList.remove('is-hover'));
      hideTooltip();
    });

  return { frontier: fp.map((p) => p.m), count: pts.length };
}
