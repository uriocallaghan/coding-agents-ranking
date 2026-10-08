import type { ModelEntry, RankingData } from './lib/types.ts';

export type MetricKey = 'coding' | 'agentic' | 'intelligence' | 'arenaCode' | 'arenaAgent';
export type EffortMode = 'standard' | 'all';
export type XKey = 'price' | 'speed';
export type Period = 'all' | '12m' | '6m';

export interface Metric {
  key: MetricKey;
  label: string;
  short: string;
  source: 'Artificial Analysis' | 'Arena';
  unit: string;
  description: string;
  get: (m: ModelEntry) => number | null;
  ci?: (m: ModelEntry) => number | null;
  fmt: (v: number) => string;
  /** Bars start at zero only for bounded indexes; Elo-like scores are plotted as dots. */
  zeroBased: boolean;
}

export const METRICS: Record<MetricKey, Metric> = {
  coding: {
    key: 'coding',
    label: 'Coding Index',
    short: 'Coding',
    source: 'Artificial Analysis',
    unit: 'index',
    description: "Artificial Analysis Coding Index: a composite of agentic and code-generation evaluations run independently by Artificial Analysis.",
    get: (m) => m.aa?.codingIndex ?? null,
    fmt: (v) => v.toFixed(1),
    zeroBased: true,
  },
  agentic: {
    key: 'agentic',
    label: 'Agentic Index',
    short: 'Agentic',
    source: 'Artificial Analysis',
    unit: 'index',
    description: 'Artificial Analysis Agentic Index: multi-step tool use and terminal tasks, the work a coding agent does between prompts.',
    get: (m) => m.aa?.agenticIndex ?? null,
    fmt: (v) => v.toFixed(1),
    zeroBased: true,
  },
  intelligence: {
    key: 'intelligence',
    label: 'Intelligence Index',
    short: 'Intelligence',
    source: 'Artificial Analysis',
    unit: 'index',
    description: 'Artificial Analysis Intelligence Index: general reasoning composite. Published first for new models, before their coding evaluations.',
    get: (m) => m.aa?.intelligenceIndex ?? null,
    fmt: (v) => v.toFixed(1),
    zeroBased: true,
  },
  arenaCode: {
    key: 'arenaCode',
    label: 'Arena Code',
    short: 'Arena Code',
    source: 'Arena',
    unit: 'score',
    description: 'Arena Code leaderboard: Bradley–Terry score from blind, head-to-head human votes on real coding tasks. Whiskers show the 95% confidence interval.',
    get: (m) => m.arenaCode?.score ?? null,
    ci: (m) => m.arenaCode?.ci ?? null,
    fmt: (v) => Math.round(v).toString(),
    zeroBased: false,
  },
  arenaAgent: {
    key: 'arenaAgent',
    label: 'Arena Agent',
    short: 'Arena Agent',
    source: 'Arena',
    unit: '%',
    description: 'Arena Agent leaderboard: net improvement of real coding-agent sessions, measured from user outcomes. Whiskers show the 95% confidence interval.',
    get: (m) => m.arenaAgent?.score ?? null,
    ci: (m) => m.arenaAgent?.ci ?? null,
    fmt: (v) => `${v.toFixed(1)}%`,
    zeroBased: true,
  },
};

export interface State {
  effort: EffortMode;
  metric: MetricKey;
  x: XKey;
  vendor: string;
  period: Period;
  showAll: boolean;
  sort: { key: string; dir: 1 | -1 };
}

export const DEFAULT_STATE: State = {
  effort: 'standard',
  metric: 'coding',
  x: 'price',
  vendor: 'all',
  period: 'all',
  showAll: false,
  sort: { key: 'metric', dir: -1 },
};

const PERIOD_DAYS: Record<Period, number> = { all: Infinity, '12m': 365, '6m': 182 };

/** Applies effort mode, vendor and release-period filters. */
export function filterModels(data: RankingData, s: State): ModelEntry[] {
  const now = Date.now();
  const days = PERIOD_DAYS[s.period];
  return data.models.filter((m) => {
    if (s.effort === 'standard' && !m.isStandard) return false;
    if (s.vendor !== 'all' && m.vendor !== s.vendor) return false;
    if (Number.isFinite(days)) {
      if (!m.releaseDate) return true;
      if ((now - Date.parse(m.releaseDate)) / 86_400_000 > days) return false;
    }
    return true;
  });
}

const KEYS: (keyof State)[] = ['effort', 'metric', 'x', 'vendor', 'period'];

export function readStateFromURL(): State {
  const s: State = { ...DEFAULT_STATE, sort: { ...DEFAULT_STATE.sort } };
  try {
    const q = new URLSearchParams(location.search);
    for (const k of KEYS) {
      const v = q.get(k);
      if (v !== null) (s as unknown as Record<string, string>)[k] = v;
    }
  } catch {
    /* ignore */
  }
  if (!(s.metric in METRICS)) s.metric = DEFAULT_STATE.metric;
  if (!['standard', 'all'].includes(s.effort)) s.effort = DEFAULT_STATE.effort;
  if (!['price', 'speed'].includes(s.x)) s.x = DEFAULT_STATE.x;
  if (!['all', '12m', '6m'].includes(s.period)) s.period = DEFAULT_STATE.period;
  return s;
}

export function writeStateToURL(s: State) {
  try {
    const q = new URLSearchParams();
    for (const k of KEYS) if (s[k] !== DEFAULT_STATE[k]) q.set(k, String(s[k]));
    const qs = q.toString();
    history.replaceState(null, '', qs ? `?${qs}${location.hash}` : `${location.pathname}${location.hash}`);
  } catch {
    /* ignore */
  }
}
