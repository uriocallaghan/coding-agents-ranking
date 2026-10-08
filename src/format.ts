import { EFFORT_LABEL } from './lib/effort.ts';
import type { ModelEntry } from './lib/types.ts';

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

export const fmtPrice = (v: number | null | undefined) => (v == null ? '—' : v < 1 ? `$${v.toFixed(2)}` : v < 10 ? `$${v.toFixed(2)}` : `$${v.toFixed(1)}`);
export const fmtSpeed = (v: number | null | undefined) => (v == null ? '—' : `${Math.round(v)}`);
export const fmtNum = (v: number | null | undefined, d = 1) => (v == null ? '—' : v.toFixed(d));

export function effortChip(m: ModelEntry, opts: { highlightStandard?: boolean } = {}): string {
  const std = opts.highlightStandard && m.isStandard;
  return `<span class="chip${std ? ' chip--std' : ''}" title="${std ? 'Standard (provider default) effort' : 'Reasoning effort'}">${EFFORT_LABEL[m.effort]}</span>`;
}

export function timeAgo(iso: string): string {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 90) return 'just now';
  const m = s / 60;
  if (m < 60) return `${Math.round(m)} min ago`;
  const h = m / 60;
  if (h < 36) return `${Math.round(h)} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

export function fmtDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en', { month: 'short', year: '2-digit' });
}
