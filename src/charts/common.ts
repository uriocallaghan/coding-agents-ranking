import { select, type Selection } from 'd3-selection';
import 'd3-transition';

export type SVGSel = Selection<SVGSVGElement, unknown, null, undefined>;
export type GSel = Selection<SVGGElement, unknown, null, undefined>;

export const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
export const DURATION = () => (reduceMotion() ? 0 : 650);

export interface Frame {
  svg: SVGSel;
  width: number;
  height: number;
  m: { top: number; right: number; bottom: number; left: number };
  layer: (name: string) => GSel;
}

/** Creates (once) and sizes a responsive SVG inside `host`, with named layers drawn in creation order. */
export function frame(host: HTMLElement, layers: string[], opts: { aspect: number; min: number; max: number; margin?: Partial<Frame['m']> }): Frame {
  const width = Math.max(280, host.clientWidth);
  const height = Math.round(Math.min(opts.max, Math.max(opts.min, width * opts.aspect)));
  const narrow = width < 560;
  const m = { top: 20, right: narrow ? 12 : 28, bottom: 46, left: narrow ? 40 : 52, ...opts.margin };
  let svg = select(host).select<SVGSVGElement>('svg');
  if (svg.empty()) {
    svg = select(host).append('svg').attr('class', 'chart-svg') as SVGSel;
    for (const l of layers) svg.append('g').attr('class', `layer layer-${l}`);
  }
  svg.attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`);
  return { svg, width, height, m, layer: (name) => svg.select<SVGGElement>(`.layer-${name}`) };
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
const overlaps = (a: Box, b: Box) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/**
 * Greedy direct labelling: tries right, left, above, below each anchor and
 * drops a label that would collide with a placed label, a protected box, or the plot edge.
 */
export function placeLabels<T>(
  g: GSel,
  items: { key: string; x: number; y: number; text: string; datum: T; strong?: boolean }[],
  bounds: Box,
  avoid: Box[] = [],
) {
  g.selectAll('*').remove();
  const placed: Box[] = [...avoid];
  for (const it of items) {
    const t = g.append('text').attr('class', `label${it.strong ? ' label--strong' : ''}`).text(it.text);
    const node = t.node()!;
    const w = node.getComputedTextLength();
    const h = 12;
    const gap = 8;
    const options = [
      { x: it.x + gap, y: it.y + 4, anchor: 'start', box: { x: it.x + gap, y: it.y - h / 2 - 1, w, h } },
      { x: it.x - gap, y: it.y + 4, anchor: 'end', box: { x: it.x - gap - w, y: it.y - h / 2 - 1, w, h } },
      { x: it.x, y: it.y - gap - 2, anchor: 'middle', box: { x: it.x - w / 2, y: it.y - gap - h, w, h } },
      { x: it.x, y: it.y + gap + 10, anchor: 'middle', box: { x: it.x - w / 2, y: it.y + gap, w, h } },
    ];
    const ok = options.find(
      (o) => o.box.x >= bounds.x && o.box.x + o.box.w <= bounds.x + bounds.w && o.box.y >= bounds.y - 4 && o.box.y + o.box.h <= bounds.y + bounds.h && !placed.some((p) => overlaps(p, o.box)),
    );
    if (!ok) {
      t.remove();
      continue;
    }
    t.attr('x', ok.x).attr('y', ok.y).attr('text-anchor', ok.anchor);
    placed.push(ok.box);
  }
}

/** Observes width changes and re-runs `draw` (debounced to a frame). */
export function onResize(host: HTMLElement, draw: () => void) {
  let w = host.clientWidth;
  let raf = 0;
  new ResizeObserver(() => {
    if (Math.abs(host.clientWidth - w) < 2) return;
    w = host.clientWidth;
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(draw);
  }).observe(host);
}
