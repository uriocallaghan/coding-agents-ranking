import { getJSON, num } from './http.ts';

export interface ArenaRecord {
  rank: number | null;
  model: string;
  vendor: string | null;
  license: string | null;
  score: number;
  ci: number | null;
  votes: number | null;
  dimensions?: { name: string; score: number | null; ci: number | null }[];
}

export interface ArenaResult {
  records: ArenaRecord[];
  via: string;
  fetchedAt: string;
  upstreamUpdatedAt: string | null;
}

/**
 * Arena (arena.ai) has no public API. Its leaderboards are captured daily into
 * structured JSON by the open-source arena-ai-leaderboards project; we read
 * that, from GitHub first and its REST mirror second.
 */
const RAW = 'https://raw.githubusercontent.com/oolong-tea-2026/arena-ai-leaderboards/main/data';
const REST = 'https://api.wulong.dev/arena-ai-leaderboards/v1/leaderboard';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});

/** Primary dimension of the agent leaderboard. */
export const AGENT_PRIMARY = 'Net Improvement';

function parseBoard(body: unknown, kind: 'code' | 'agent'): { records: ArenaRecord[]; meta: Obj } {
  const b = obj(body);
  const meta = obj(b.meta);
  const models = Array.isArray(b.models) ? b.models.map(obj) : [];
  const records: ArenaRecord[] = [];
  for (const m of models) {
    const model = typeof m.model === 'string' ? m.model.trim() : '';
    if (!model) continue;
    let score = num(m.score);
    let ci = num(m.ci);
    let dimensions: ArenaRecord['dimensions'];
    if (kind === 'agent') {
      dimensions = (Array.isArray(m.scores) ? m.scores : []).map(obj).map((s) => ({ name: String(s.name ?? ''), score: num(s.score), ci: num(s.ci) }));
      const primary = dimensions.find((d) => d.name === AGENT_PRIMARY) ?? dimensions[0];
      score = primary?.score ?? null;
      ci = primary?.ci ?? null;
    }
    if (score === null) continue;
    records.push({
      rank: num(m.rank),
      model,
      vendor: typeof m.vendor === 'string' ? m.vendor : null,
      license: typeof m.license === 'string' ? m.license : null,
      score,
      ci,
      votes: num(m.votes ?? m.sessions),
      dimensions,
    });
  }
  return { records, meta };
}

export async function fetchArena(kind: 'code' | 'agent'): Promise<ArenaResult> {
  const errors: string[] = [];
  try {
    const latest = obj(await getJSON(`${RAW}/latest.json`));
    const path = String(latest.path ?? latest.date);
    const { records, meta } = parseBoard(await getJSON(`${RAW}/${path}/${kind}.json`), kind);
    if (records.length) {
      return { records, via: `arena.ai/leaderboard/${kind} (daily snapshot ${path})`, fetchedAt: String(meta.fetched_at ?? new Date().toISOString()), upstreamUpdatedAt: typeof meta.last_updated === 'string' ? meta.last_updated : null };
    }
    errors.push('github snapshot: empty');
  } catch (e) {
    errors.push(`github snapshot: ${(e as Error).message}`);
  }
  try {
    const { records, meta } = parseBoard(await getJSON(`${REST}?name=${kind}`), kind);
    if (records.length) {
      return { records, via: `arena.ai/leaderboard/${kind} (REST mirror)`, fetchedAt: String(meta.fetched_at ?? new Date().toISOString()), upstreamUpdatedAt: typeof meta.last_updated === 'string' ? meta.last_updated : null };
    }
    errors.push('rest mirror: empty');
  } catch (e) {
    errors.push(`rest mirror: ${(e as Error).message}`);
  }
  throw new Error(errors.join(' | '));
}
