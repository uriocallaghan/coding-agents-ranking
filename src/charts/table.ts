import { esc, effortChip, fmtDate, fmtNum, fmtPrice, fmtSpeed } from '../format.ts';
import type { ModelEntry } from '../lib/types.ts';
import type { Metric } from '../state.ts';

interface Col {
  key: string;
  label: string;
  num?: boolean;
  title?: string;
  get: (m: ModelEntry) => number | string | null;
  cell: (m: ModelEntry) => string;
}

const COLS: Col[] = [
  { key: 'family', label: 'Model', get: (m) => m.family.toLowerCase(), cell: (m) => `<span class="t-model">${esc(m.family)}</span>` },
  { key: 'effort', label: 'Effort', get: (m) => m.effort, cell: (m) => effortChip(m, { highlightStandard: true }) },
  { key: 'vendor', label: 'Provider', get: (m) => m.vendor.toLowerCase(), cell: (m) => `<span class="t-muted t-trunc" title="${esc(m.vendor)}">${esc(m.vendor)}</span>` },
  { key: 'coding', label: 'Coding', num: true, get: (m) => m.aa?.codingIndex ?? null, cell: (m) => fmtNum(m.aa?.codingIndex) },
  { key: 'agentic', label: 'Agentic', num: true, get: (m) => m.aa?.agenticIndex ?? null, cell: (m) => fmtNum(m.aa?.agenticIndex) },
  { key: 'intelligence', label: 'Intel.', title: 'Artificial Analysis Intelligence Index', num: true, get: (m) => m.aa?.intelligenceIndex ?? null, cell: (m) => fmtNum(m.aa?.intelligenceIndex) },
  { key: 'arenaCode', label: 'Arena', title: 'Arena Code score (± 95% CI)', num: true, get: (m) => m.arenaCode?.score ?? null, cell: (m) => (m.arenaCode ? `${Math.round(m.arenaCode.score)}<span class="t-ci">±${m.arenaCode.ci ?? '?'}</span>` : '—') },
  { key: 'arenaAgent', label: 'Agent', title: 'Arena Agent: net improvement', num: true, get: (m) => m.arenaAgent?.score ?? null, cell: (m) => (m.arenaAgent ? `${m.arenaAgent.score.toFixed(1)}%` : '—') },
  { key: 'price', label: '$ / 1M', num: true, get: (m) => m.aa?.priceBlended ?? null, cell: (m) => fmtPrice(m.aa?.priceBlended) },
  { key: 'speed', label: 'Tok/s', num: true, get: (m) => m.aa?.speed ?? null, cell: (m) => fmtSpeed(m.aa?.speed) },
  { key: 'released', label: 'Released', get: (m) => m.releaseDate ?? '', cell: (m) => `<span class="t-muted">${fmtDate(m.releaseDate)}</span>` },
];

export function renderTable(host: HTMLElement, models: ModelEntry[], metric: Metric, sort: { key: string; dir: 1 | -1 }, onSort: (key: string) => void) {
  const key = sort.key === 'metric' ? metric.key : sort.key;
  const col = COLS.find((c) => c.key === key) ?? COLS[3];
  const rows = [...models].sort((a, b) => {
    const va = col.get(a);
    const vb = col.get(b);
    if (va === null && vb === null) return 0;
    if (va === null) return 1; // missing values always last
    if (vb === null) return -1;
    return (va < vb ? -1 : va > vb ? 1 : 0) * sort.dir;
  });
  const head = COLS.map((c) => {
    const active = c.key === col.key;
    const aria = active ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none';
    return `<th scope="col" class="${c.num ? 'num' : ''}${active ? ' is-sorted' : ''}${c.key === metric.key ? ' is-metric' : ''}" aria-sort="${aria}"><button type="button" data-key="${c.key}"${c.title ? ` title="${c.title}"` : ''}>${c.label}<span class="sort-ind">${active ? (sort.dir === 1 ? '↑' : '↓') : ''}</span></button></th>`;
  }).join('');
  const body = rows
    .map((m, i) => `<tr>${`<td class="num t-muted">${i + 1}</td>`}${COLS.map((c) => `<td class="${c.num ? 'num' : ''}${c.key === metric.key ? ' is-metric' : ''}">${c.cell(m)}</td>`).join('')}</tr>`)
    .join('');
  host.innerHTML = `<table class="data-table"><thead><tr><th scope="col" class="num">#</th>${head}</tr></thead><tbody>${body}</tbody></table>`;
  host.querySelectorAll<HTMLButtonElement>('th button').forEach((b) => b.addEventListener('click', () => onSort(b.dataset.key!)));
}
