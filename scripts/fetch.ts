/**
 * Fetches Artificial Analysis + Arena data, merges it and writes
 * public/data/ranking.json. Each source's normalized payload is cached in
 * data/sources/ so a failing upstream degrades to its last good snapshot
 * (flagged as stale) instead of breaking the site.
 *
 *   AA_API_KEY=... npm run fetch
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { RankingData, SourceStatus } from '../src/lib/types.ts';
import { buildModels, type AliasConfig } from './build.ts';
import { fetchArtificialAnalysis, type AARecord } from './sources/aa.ts';
import { fetchArena, type ArenaRecord } from './sources/arena.ts';
import type { StandardConfig } from '../src/lib/standard.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = resolve(ROOT, 'public/data/ranking.json');
const CACHE = resolve(ROOT, 'data/sources');
const HISTORY = resolve(ROOT, 'data/history');

const readJSON = <T>(p: string): T | null => (existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : null);
const writeJSON = (p: string, v: unknown, pretty = true) => {
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, JSON.stringify(v, null, pretty ? 2 : 0) + '\n');
};

interface Cached<T> {
  records: T[];
  via: string;
  fetchedAt: string;
  upstreamUpdatedAt: string | null;
}

/** Runs a source; validates it; falls back to the cached copy on failure. */
async function load<T>(name: string, run: () => Promise<Cached<T>>, valid: (records: T[]) => string | null): Promise<{ data: Cached<T>; status: SourceStatus }> {
  const cachePath = resolve(CACHE, `${name}.json`);
  try {
    const data = await run();
    const problem = valid(data.records);
    if (problem) throw new Error(`validation failed: ${problem}`);
    writeJSON(cachePath, data);
    console.log(`[${name}] ok: ${data.records.length} records via ${data.via}`);
    return { data, status: { ok: true, via: data.via, fetchedAt: data.fetchedAt, upstreamUpdatedAt: data.upstreamUpdatedAt, count: data.records.length } };
  } catch (e) {
    const error = (e as Error).message;
    const cached = readJSON<Cached<T>>(cachePath);
    if (!cached) throw new Error(`[${name}] failed and no cached copy: ${error}`);
    console.warn(`[${name}] FAILED, using cached snapshot from ${cached.fetchedAt}: ${error}`);
    return { data: cached, status: { ok: false, via: cached.via, fetchedAt: cached.fetchedAt, upstreamUpdatedAt: cached.upstreamUpdatedAt, count: cached.records.length, error: error.slice(0, 300) } };
  }
}

async function main() {
  const std = readJSON<StandardConfig>(resolve(ROOT, 'config/standard-effort.json'));
  const alias = readJSON<AliasConfig>(resolve(ROOT, 'config/aliases.json'));
  if (!std || !alias) throw new Error('missing config/standard-effort.json or config/aliases.json');

  const [aa, code, agent] = await Promise.all([
    load<AARecord>(
      'artificial-analysis',
      async () => {
        const r = await fetchArtificialAnalysis();
        return { ...r, upstreamUpdatedAt: null };
      },
      (recs) => {
        const n = recs.filter((r) => r.codingIndex !== null).length;
        return n < 30 ? `only ${n} models with a Coding Index` : null;
      },
    ),
    load<ArenaRecord>('arena-code', () => fetchArena('code'), (recs) => (recs.length < 5 ? `only ${recs.length} rows` : null)),
    load<ArenaRecord>('arena-agent', () => fetchArena('agent'), (recs) => (recs.length < 3 ? `only ${recs.length} rows` : null)),
  ]);

  const models = buildModels(aa.data.records, code.data.records, agent.data.records, std, alias);
  const sources = { artificialAnalysis: aa.status, arenaCode: code.status, arenaAgent: agent.status };

  // Only touch the file when the data itself changed, so "updated" means something.
  const prev = readJSON<RankingData>(OUT);
  const strip = (s: RankingData['sources']) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, { ...v, fetchedAt: null }]));
  if (prev && JSON.stringify(prev.models) === JSON.stringify(models) && JSON.stringify(strip(prev.sources)) === JSON.stringify(strip(sources))) {
    console.log('No data changes.');
    return;
  }

  const now = new Date().toISOString();
  const data: RankingData = { updatedAt: now, sources, models };
  writeJSON(OUT, data, false);

  // Compact daily history of the standard-effort leaderboard.
  const history = models
    .filter((m) => m.isStandard)
    .map((m) => ({ id: m.id, c: m.aa?.codingIndex ?? null, a: m.aa?.agenticIndex ?? null, p: m.aa?.priceBlended ?? null, e: m.arenaCode?.score ?? null, g: m.arenaAgent?.score ?? null }));
  writeJSON(resolve(HISTORY, `${now.slice(0, 10)}.json`), { date: now.slice(0, 10), models: history }, false);

  const std_ = models.filter((m) => m.isStandard);
  console.log(`Wrote ${models.length} variants (${std_.length} standard). Arena matched: code ${models.filter((m) => m.arenaCode && m.aa).length}/${code.data.records.length}, agent ${models.filter((m) => m.arenaAgent && m.aa).length}/${agent.data.records.length}.`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
