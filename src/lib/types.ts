/** Reasoning-effort level of a model variant. `default` = reasoning on, no explicit level. */
export type Effort = 'none' | 'minimal' | 'low' | 'medium' | 'default' | 'high' | 'xhigh' | 'max';

export interface ArenaScore {
  score: number;
  ci: number | null;
  votes: number | null;
  rank: number | null;
  /** Name as shown on arena.ai */
  name: string;
}

export interface ArenaAgentScore {
  /** Primary dimension ("Net Improvement"), in percentage points */
  score: number;
  ci: number | null;
  sessions: number | null;
  rank: number | null;
  name: string;
  dimensions: { name: string; score: number | null; ci: number | null }[];
}

export interface AAScores {
  slug: string;
  name: string;
  codingIndex: number | null;
  agenticIndex: number | null;
  intelligenceIndex: number | null;
  /** USD per 1M input tokens */
  priceInput: number | null;
  /** USD per 1M output tokens */
  priceOutput: number | null;
  /** USD per 1M tokens, blended 3:1 input:output (Artificial Analysis convention) */
  priceBlended: number | null;
  /** Median output tokens per second */
  speed: number | null;
  /** Median time to first answer token, seconds */
  ttfa: number | null;
}

export interface ModelEntry {
  id: string;
  /** Family display name, e.g. "Claude Opus 5" */
  family: string;
  familyKey: string;
  vendor: string;
  effort: Effort;
  /** True for the variant a provider ships by default (see config/standard-effort.json) */
  isStandard: boolean;
  /** True when the family has a single variant in the data */
  onlyVariant: boolean;
  open: boolean | null;
  releaseDate: string | null;
  note: string | null;
  aa: AAScores | null;
  arenaCode: ArenaScore | null;
  arenaAgent: ArenaAgentScore | null;
}

export interface SourceStatus {
  ok: boolean;
  /** Where the data actually came from on this run */
  via: string;
  fetchedAt: string | null;
  /** Upstream "last updated" when known */
  upstreamUpdatedAt: string | null;
  count: number;
  error?: string;
}

export interface RankingData {
  updatedAt: string;
  sources: {
    artificialAnalysis: SourceStatus;
    arenaCode: SourceStatus;
    arenaAgent: SourceStatus;
  };
  models: ModelEntry[];
}
