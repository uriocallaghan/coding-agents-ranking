import { scaleLinear } from 'd3-scale';
import { select } from 'd3-selection';
import { EFFORT_LABEL, effortRank } from '../lib/effort.ts';
import type { ModelEntry } from '../lib/types.ts';
import type { Metric } from '../state.ts';
import { DURATION } from './common.ts';
import { hideTooltip, modelTooltipHTML, showTooltip } from './tooltip.ts';

const SHORT: Record<string, string> = { none: 'Off', minimal: 'Min', low: 'L', medium: 'M', default: 'R', high: 'H', xhigh: 'XH', max: 'Max' };
const ROWS = 12;

/**
 * "What effort buys": one row per model family, a dot per effort level on a
 * shared axis, the standard (provider-default) level highlighted.
 */
export function renderEffort(host: HTMLElement, models: ModelEntry[], metric: Metric): number {
  const fams = new Map<string, { m: ModelEntry; v: number }[]>();
  for (const m of models) {
    const v = metric.get(m);
    if (v === null) continue;
    fams.set(m.familyKey, [...(fams.get(m.familyKey) ?? []), { m, v }]);
  }
  const groups = [...fams.values()]
    .filter((g) => g.length > 1)
    .map((g) => g.sort((a, b) => effortRank(a.m.effort) - effortRank(b.m.effort)))
    .sort((a, b) => Math.max(...b.map((d) => d.v)) - Math.max(...a.map((d) => d.v)))
    .slice(0, ROWS);

  const width = Math.max(280, host.clientWidth);
  const narrow = width < 560;
  const labelW = narrow ? 0 : 190;
  const rowH = narrow ? 58 : 44;
  const m = { top: 8, right: 20, bottom: 34, left: labelW + 12 };
  const height = m.top + m.bottom + groups.length * rowH;
  const svg = select(host).selectAll<SVGSVGElement, null>('svg').data([null]).join('svg').attr('class', 'chart-svg').attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`);
  svg.selectAll('*').remove();
  if (!groups.length) {
    svg.attr('height', 80).append('text').attr('class', 'empty-text').attr('x', width / 2).attr('y', 40).attr('text-anchor', 'middle').text('No model in this filter is published at more than one effort level.');
    return 0;
  }

  const all = groups.flat().map((d) => d.v);
  const pad = (Math.max(...all) - Math.min(...all)) * 0.04 || 2;
  const x = scaleLinear().domain([Math.min(...all) - pad, Math.max(...all) + pad]).nice().range([m.left, width - m.right]);
  const dur = DURATION();

  svg.append('g').selectAll('line').data(x.ticks(narrow ? 4 : 8)).join('line').attr('class', 'grid grid--x').attr('x1', (d) => x(d)).attr('x2', (d) => x(d)).attr('y1', m.top).attr('y2', height - m.bottom);
  svg.append('g').selectAll('text').data(x.ticks(narrow ? 4 : 8)).join('text').attr('class', 'tick num').attr('x', (d) => x(d)).attr('y', height - m.bottom + 20).attr('text-anchor', 'middle').text((d) => String(d));
  svg.append('text').attr('class', 'axis-title').attr('x', width - m.right).attr('y', height - 4).attr('text-anchor', 'end').text(`${metric.label} →`);

  groups.forEach((g, i) => {
    const cy = m.top + i * rowH + (narrow ? 36 : rowH / 2);
    const row = svg.append('g').attr('class', 'effort-row');
    row.append('line').attr('class', 'row-rule').attr('x1', narrow ? m.left : 0).attr('x2', width - m.right).attr('y1', m.top + (i + 1) * rowH).attr('y2', m.top + (i + 1) * rowH);
    row
      .append('text')
      .attr('class', 'row-label')
      .attr('x', narrow ? m.left : 0)
      .attr('y', narrow ? cy - 20 : cy + 4)
      .text(g[0].m.family);
    const vs = g.map((d) => d.v);
    row.append('line').attr('class', 'effort-span').attr('x1', x(Math.min(...vs))).attr('x2', x(Math.min(...vs))).attr('y1', cy).attr('y2', cy).transition().duration(dur).attr('x2', x(Math.max(...vs)));
    // Standard dot drawn last so a neighbour at the same score can't hide it.
    const dots = row.selectAll('g.d').data([...g].sort((a, b) => Number(a.m.isStandard) - Number(b.m.isStandard))).join('g').attr('class', 'd');
    dots
      .append('circle')
      .attr('class', (d) => `pt pt--solid${d.m.isStandard ? ' pt--front' : ''}`)
      .attr('cx', (d) => x(d.v))
      .attr('cy', cy)
      .attr('r', 0)
      .transition()
      .delay((_d, j) => j * 40)
      .duration(dur)
      .attr('r', (d) => (d.m.isStandard ? 6 : 4.5));
    // Effort tags: standard first, then the extremes, then the rest; above or
    // below the dot, skipped if they'd collide (the tooltip still has it).
    const placed: { side: number; x0: number; x1: number }[] = [];
    const order = g.map((d, j) => ({ d, j, pri: d.m.isStandard ? 0 : j === 0 || j === g.length - 1 ? 1 : 2 })).sort((a, b) => a.pri - b.pri);
    for (const { d } of order) {
      const text = SHORT[d.m.effort] ?? EFFORT_LABEL[d.m.effort];
      const w = text.length * 6.2 + 4;
      const cx = x(d.v);
      const side = [-1, 1].find((sd) => !placed.some((p) => p.side === sd && cx - w / 2 < p.x1 && cx + w / 2 > p.x0));
      if (side === undefined) continue;
      placed.push({ side, x0: cx - w / 2, x1: cx + w / 2 });
      row
        .append('text')
        .attr('class', `effort-tag${d.m.isStandard ? ' is-std' : ''}`)
        .attr('x', cx)
        .attr('y', side < 0 ? cy - 11 : cy + 18)
        .attr('text-anchor', 'middle')
        .text(text);
    }
    dots
      .append('circle')
      .attr('class', 'hit')
      .attr('cx', (d) => x(d.v))
      .attr('cy', cy)
      .attr('r', 11)
      .on('pointerenter pointermove', (e: PointerEvent, d) => showTooltip(modelTooltipHTML(d.m, metric.key), e.clientX, e.clientY))
      .on('pointerleave', hideTooltip);
  });
  return groups.length;
}
