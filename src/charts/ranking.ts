import { esc, effortChip } from '../format.ts';
import type { ModelEntry } from '../lib/types.ts';
import type { Metric } from '../state.ts';
import { hideTooltip, modelTooltipHTML, showTooltip } from './tooltip.ts';

const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const LIMIT = 15;

/** Horizontal ranking. Rows are keyed by model id and animated (FLIP) when the order changes. */
export function renderRanking(root: HTMLElement, models: ModelEntry[], metric: Metric, opts: { showAll: boolean; highlightStandard: boolean; onToggleAll: () => void }) {
  const list = root.querySelector<HTMLElement>('.rank-list')!;
  const more = root.querySelector<HTMLButtonElement>('.rank-more')!;
  const rows = models
    .map((m) => ({ m, v: metric.get(m), ci: metric.ci?.(m) ?? null }))
    .filter((r): r is { m: ModelEntry; v: number; ci: number | null } => r.v !== null)
    .sort((a, b) => b.v - a.v);

  const shown = opts.showAll ? rows : rows.slice(0, LIMIT);

  // Scale: bounded indexes start at zero; Elo-like scores zoom on their range.
  const hi = Math.max(...shown.map((r) => r.v + (r.ci ?? 0)));
  const lo = Math.min(...shown.map((r) => r.v - (r.ci ?? 0)));
  let d0: number, d1: number;
  if (metric.zeroBased) {
    d0 = Math.min(0, lo);
    d1 = hi <= 100 && metric.unit === 'index' ? Math.max(Math.ceil(hi / 10) * 10, 10) : hi * 1.05;
  } else {
    const pad = (hi - lo) * 0.08 || 10;
    d0 = lo - pad;
    d1 = hi + pad;
  }
  const pct = (v: number) => ((v - d0) / (d1 - d0)) * 100;

  // FLIP: remember where rows were.
  const before = new Map<string, number>();
  for (const el of list.children) before.set((el as HTMLElement).dataset.id!, el.getBoundingClientRect().top);

  const existing = new Map<string, HTMLElement>();
  for (const el of [...list.children]) existing.set((el as HTMLElement).dataset.id!, el as HTMLElement);

  const frag = document.createDocumentFragment();
  shown.forEach(({ m, v, ci }, i) => {
    let row = existing.get(m.id);
    if (!row) {
      row = document.createElement('li');
      row.className = 'rank-row is-new';
      row.dataset.id = m.id;
      row.innerHTML = `
        <span class="rank-pos num"></span>
        <span class="rank-name"><span class="rank-family"></span><span class="rank-meta"></span></span>
        <span class="rank-track"><span class="rank-bar"></span><span class="rank-ci"></span><span class="rank-dot"></span></span>
        <span class="rank-value num"></span>`;
      row.addEventListener('pointermove', (e) => showTooltip(modelTooltipHTML((row as HTMLElement & { _m: ModelEntry })._m, metric.key), e.clientX, e.clientY));
      row.addEventListener('pointerleave', hideTooltip);
    }
    existing.delete(m.id);
    (row as HTMLElement & { _m: ModelEntry })._m = m;
    row.classList.toggle('is-top', i === 0);
    row.classList.toggle('is-dot', !metric.zeroBased);
    row.querySelector('.rank-pos')!.textContent = String(i + 1).padStart(2, '0');
    row.querySelector('.rank-family')!.textContent = m.family;
    row.querySelector('.rank-meta')!.innerHTML = `${effortChip(m, { highlightStandard: opts.highlightStandard })}<span class="rank-vendor">${esc(m.vendor)}</span>`;
    row.querySelector('.rank-value')!.textContent = metric.fmt(v);
    const bar = row.querySelector<HTMLElement>('.rank-bar')!;
    const dot = row.querySelector<HTMLElement>('.rank-dot')!;
    const ciEl = row.querySelector<HTMLElement>('.rank-ci')!;
    const base = pct(Math.max(d0, 0));
    if (metric.zeroBased) {
      bar.style.left = `${Math.min(base, pct(v))}%`;
      bar.style.width = `${Math.abs(pct(v) - base)}%`;
    } else {
      bar.style.left = '0%';
      bar.style.width = '0%';
    }
    dot.style.left = `${pct(v)}%`;
    if (ci) {
      ciEl.style.left = `${pct(v - ci)}%`;
      ciEl.style.width = `${pct(v + ci) - pct(v - ci)}%`;
      ciEl.style.opacity = '1';
    } else {
      ciEl.style.opacity = '0';
    }
    row.setAttribute('aria-label', `${i + 1}. ${m.family}, ${m.effort} effort, ${metric.label} ${metric.fmt(v)}`);
    frag.appendChild(row);
  });
  for (const el of existing.values()) el.remove();
  list.appendChild(frag);

  if (!reduceMotion()) {
    for (const el of list.children as HTMLCollectionOf<HTMLElement>) {
      const prev = before.get(el.dataset.id!);
      if (prev === undefined) continue;
      const dy = prev - el.getBoundingClientRect().top;
      if (Math.abs(dy) > 1) el.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.2,.7,.2,1)' });
    }
  }
  requestAnimationFrame(() => list.querySelectorAll('.is-new').forEach((el) => el.classList.remove('is-new')));

  const empty = root.querySelector<HTMLElement>('.rank-empty')!;
  empty.hidden = rows.length > 0;
  more.hidden = rows.length <= LIMIT;
  more.textContent = opts.showAll ? 'Show top 15' : `Show all ${rows.length}`;
  more.onclick = opts.onToggleAll;
}
