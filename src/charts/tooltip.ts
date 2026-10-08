import { esc, effortChip, fmtNum, fmtPrice, fmtSpeed } from '../format.ts';
import type { ModelEntry } from '../lib/types.ts';
import type { MetricKey } from '../state.ts';

let el: HTMLDivElement | null = null;

function ensure(): HTMLDivElement {
  if (!el) {
    el = document.createElement('div');
    el.className = 'tooltip';
    el.setAttribute('role', 'tooltip');
    document.body.appendChild(el);
  }
  return el;
}

export function modelTooltipHTML(m: ModelEntry, active?: MetricKey): string {
  const row = (key: MetricKey | 'price' | 'speed', label: string, value: string) =>
    value === '—' ? '' : `<div class="tt-row${key === active ? ' is-active' : ''}"><span>${label}</span><span class="num">${value}</span></div>`;
  const ci = (v: number | null | undefined, d = 0) => (v == null ? '' : ` <span class="tt-ci">±${v.toFixed(d)}</span>`);
  return `
    <div class="tt-head">
      <div class="tt-name">${esc(m.family)}</div>
      <div class="tt-meta">${effortChip(m, { highlightStandard: true })}<span>${esc(m.vendor)}</span></div>
    </div>
    <div class="tt-body">
      ${row('coding', 'Coding Index', fmtNum(m.aa?.codingIndex))}
      ${row('agentic', 'Agentic Index', fmtNum(m.aa?.agenticIndex))}
      ${row('intelligence', 'Intelligence Index', fmtNum(m.aa?.intelligenceIndex))}
      ${m.arenaCode ? row('arenaCode', 'Arena Code', `${Math.round(m.arenaCode.score)}${ci(m.arenaCode.ci)}`) : ''}
      ${m.arenaAgent ? row('arenaAgent', 'Arena Agent', `${m.arenaAgent.score.toFixed(1)}%${ci(m.arenaAgent.ci, 1)}`) : ''}
      ${row('price', 'Price / 1M tok (3:1)', fmtPrice(m.aa?.priceBlended))}
      ${row('speed', 'Output tok/s', fmtSpeed(m.aa?.speed))}
    </div>
    ${m.note ? `<div class="tt-note">${esc(m.note)}</div>` : ''}`;
}

export function showTooltip(html: string, clientX: number, clientY: number) {
  const t = ensure();
  t.innerHTML = html;
  t.classList.add('is-visible');
  const pad = 14;
  const { width, height } = t.getBoundingClientRect();
  let x = clientX + pad;
  let y = clientY + pad;
  if (x + width > window.innerWidth - 8) x = clientX - width - pad;
  if (y + height > window.innerHeight - 8) y = clientY - height - pad;
  t.style.transform = `translate(${Math.max(8, x)}px, ${Math.max(8, y)}px)`;
}

export function hideTooltip() {
  el?.classList.remove('is-visible');
}
