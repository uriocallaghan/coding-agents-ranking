import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles.css';
import { renderAgreement } from './charts/agreement.ts';
import { onResize } from './charts/common.ts';
import { renderEffort } from './charts/effort.ts';
import { renderFrontier } from './charts/frontier.ts';
import { renderRanking } from './charts/ranking.ts';
import { renderTable } from './charts/table.ts';
import { hideTooltip } from './charts/tooltip.ts';
import { esc, effortChip, fmtPrice, timeAgo } from './format.ts';
import type { ModelEntry, RankingData } from './lib/types.ts';
import { filterModels, METRICS, readStateFromURL, writeStateToURL, type Metric, type State } from './state.ts';

const $ = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;

let data: RankingData;
const state: State = readStateFromURL();

/** AA metric for charts that need a benchmark axis even when an Arena metric is selected. */
const benchMetric = (): Metric => (METRICS[state.metric].source === 'Artificial Analysis' ? METRICS[state.metric] : METRICS.coding);

function renderStats(models: ModelEntry[], metric: Metric) {
  const scored = models.map((m) => ({ m, v: metric.get(m) })).filter((d): d is { m: ModelEntry; v: number } => d.v !== null).sort((a, b) => b.v - a.v);
  const top = scored[0];
  // Best value: the cheapest model scoring within 90% of the leader (indexes) or 50 points (Elo).
  const threshold = top ? (metric.zeroBased ? top.v * 0.9 : top.v - 50) : Infinity;
  const value = scored.filter((d) => d.v >= threshold && d.m.aa?.priceBlended != null).sort((a, b) => a.m.aa!.priceBlended! - b.m.aa!.priceBlended!)[0];
  const fams = new Set(data.models.map((m) => m.familyKey)).size;
  const tile = (label: string, value: string, sub: string) => `<div class="stat"><div class="stat-label">${label}</div><div class="stat-value">${value}</div><div class="stat-sub">${sub}</div></div>`;
  $('#stats').innerHTML = [
    top ? tile(`Top · ${metric.short}`, esc(top.m.family), `${effortChip(top.m, { highlightStandard: true })}<span class="num">${metric.fmt(top.v)}</span>`) : tile(`Top · ${metric.short}`, '—', 'No data for this filter'),
    value ? tile('Best value', esc(value.m.family), `<span class="num">${metric.fmt(value.v)}</span> at <span class="num">${fmtPrice(value.m.aa!.priceBlended)}</span>/1M`) : tile('Best value', '—', 'Needs price data'),
    tile('Tracked', `<span class="num">${fams}</span> models`, `<span class="num">${data.models.length}</span> effort variants`),
  ].join('');
}

function renderNotice() {
  const stale = Object.entries(data.sources).filter(([, s]) => !s.ok);
  const n = $('#notice');
  n.hidden = stale.length === 0;
  if (stale.length) {
    const names: Record<string, string> = { artificialAnalysis: 'Artificial Analysis', arenaCode: 'Arena Code', arenaAgent: 'Arena Agent' };
    n.innerHTML = `Showing the last good snapshot for ${stale.map(([k, s]) => `${names[k]} (${s.fetchedAt ? timeAgo(s.fetchedAt) : 'unknown'})`).join(', ')}. The latest refresh failed.`;
  }
}

function syncControls() {
  document.querySelectorAll<HTMLElement>('.seg[data-control]').forEach((seg) => {
    const key = seg.dataset.control as keyof State;
    seg.querySelectorAll<HTMLButtonElement>('button').forEach((b) => {
      const on = String(state[key]) === b.dataset.value;
      b.setAttribute('aria-checked', String(on));
      b.tabIndex = on ? 0 : -1;
    });
  });
  $<HTMLSelectElement>('#vendor').value = state.vendor;
  $<HTMLSelectElement>('#period').value = state.period;
}

function render() {
  writeStateToURL(state);
  syncControls();
  hideTooltip();
  const metric = METRICS[state.metric];
  const models = filterModels(data, state);
  const anyEffort = filterModels(data, { ...state, effort: 'all' });
  const all = state.effort === 'all';

  renderStats(models, metric);

  $('#ranking-desc').innerHTML = `${esc(metric.description)} ${all ? 'Every published effort level is listed.' : 'One entry per model, at its standard effort.'}`;
  renderRanking($('#ranking'), models, metric, {
    showAll: state.showAll,
    highlightStandard: all,
    onToggleAll: () => {
      state.showAll = !state.showAll;
      render();
      if (!state.showAll) $('#ranking').scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
  });

  const fr = renderFrontier($('#frontier-chart'), models, metric, state.x, { allEfforts: all });
  const xWord = state.x === 'price' ? 'cost' : 'speed';
  $('#frontier-x-word').textContent = xWord;
  $('#legend-x').textContent = state.x === 'price' ? 'price' : 'speed';
  $<HTMLElement>('.lg-all').hidden = !all;
  $('#frontier-desc').innerHTML = fr.count
    ? `${fr.frontier.length} of ${fr.count} models are Pareto-optimal: no other model is both ${state.x === 'price' ? 'cheaper' : 'faster'} and better on ${esc(metric.label)}.`
    : '';

  const bm = benchMetric();
  const ne = renderEffort($('#effort-chart'), anyEffort, bm);
  $('#effort-desc').textContent = ne
    ? `${bm.label} for the top ${ne} models published at several effort levels. The gap between dots is what more thinking buys, and what it costs in tokens and latency.`
    : '';

  const ag = renderAgreement($('#agreement-chart'), anyEffort, bm);
  $('#agreement-desc').innerHTML = ag.n >= 2
    ? `Each dot is one model–effort pair present on both leaderboards. Spearman rank correlation <span class="num">ρ = ${ag.rho === null ? '—' : ag.rho.toFixed(2)}</span> across <span class="num">${ag.n}</span> pairs. Bars show Arena's 95% CI.`
    : '';

  renderTable($('#table'), models, metric, state.sort, (key) => {
    const cur = state.sort.key === 'metric' ? state.metric : state.sort.key;
    state.sort = cur === key ? { key, dir: state.sort.dir === 1 ? -1 : 1 } : { key, dir: ['family', 'effort', 'vendor', 'price'].includes(key) ? 1 : -1 };
    render();
  });
  $('#table-desc').textContent = `${models.length} ${all ? 'variants' : 'models'} in the current filter. Click a column to sort. “—” means the source hasn't published that number.`;
}

function bindControls() {
  document.querySelectorAll<HTMLElement>('.seg[data-control]').forEach((seg) => {
    const key = seg.dataset.control as 'effort' | 'metric' | 'x';
    const buttons = [...seg.querySelectorAll<HTMLButtonElement>('button')];
    const pick = (b: HTMLButtonElement) => {
      (state as unknown as Record<string, string>)[key] = b.dataset.value!;
      if (key !== 'x') state.sort = { key: 'metric', dir: -1 };
      render();
    };
    buttons.forEach((b) => b.addEventListener('click', () => pick(b)));
    seg.addEventListener('keydown', (e) => {
      const i = buttons.findIndex((b) => b.getAttribute('aria-checked') === 'true');
      const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      const next = buttons[(i + d + buttons.length) % buttons.length];
      pick(next);
      next.focus();
    });
  });
  $<HTMLSelectElement>('#vendor').addEventListener('change', (e) => {
    state.vendor = (e.target as HTMLSelectElement).value;
    render();
  });
  $<HTMLSelectElement>('#period').addEventListener('change', (e) => {
    state.period = (e.target as HTMLSelectElement).value as State['period'];
    render();
  });
  $('#theme-toggle').addEventListener('click', () => {
    const root = document.documentElement;
    const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    root.dataset.theme = dark ? 'light' : 'dark';
    try {
      localStorage.setItem('theme', root.dataset.theme);
    } catch {
      /* private mode */
    }
  });
}

async function init() {
  try {
    const res = await fetch('/data/ranking.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    data = (await res.json()) as RankingData;
  } catch (e) {
    $('#updated').textContent = 'data unavailable';
    $('#stats').innerHTML = `<p class="t-muted">Couldn't load the ranking data (${esc(String((e as Error).message))}). Please try again shortly.</p>`;
    return;
  }

  const counts = new Map<string, number>();
  for (const m of data.models) if (m.isStandard) counts.set(m.vendor, (counts.get(m.vendor) ?? 0) + 1);
  const vendorSel = $<HTMLSelectElement>('#vendor');
  for (const [v, n] of [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = `${v} (${n})`;
    vendorSel.appendChild(o);
  }
  if (state.vendor !== 'all' && !counts.has(state.vendor)) state.vendor = 'all';

  const upd = $('#updated');
  const setUpdated = () => {
    upd.textContent = `updated ${timeAgo(data.updatedAt)}`;
    upd.title = new Date(data.updatedAt).toLocaleString();
  };
  setUpdated();
  setInterval(setUpdated, 60_000);

  renderNotice();
  bindControls();
  render();
  document.body.classList.add('is-ready');

  for (const id of ['#frontier-chart', '#effort-chart', '#agreement-chart']) onResize($(id), render);
}

void init();
