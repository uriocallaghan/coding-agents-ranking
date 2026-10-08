import { getJSON, num } from './http.ts';

/** One Artificial Analysis language model, reduced to the fields this site uses. */
export interface AARecord {
  slug: string;
  name: string;
  vendor: string;
  releaseDate: string | null;
  open: boolean | null;
  codingIndex: number | null;
  agenticIndex: number | null;
  intelligenceIndex: number | null;
  priceInput: number | null;
  priceOutput: number | null;
  speed: number | null;
  ttfa: number | null;
}

export interface AAResult {
  records: AARecord[];
  via: string;
  fetchedAt: string;
}

const API = 'https://artificialanalysis.ai/api/v2/language/models/free';
const LEGACY_API = 'https://artificialanalysis.ai/api/v2/data/llms/models';
/** Public daily mirror of the same free endpoint, used when no API key is configured. */
const MIRROR = 'https://raw.githubusercontent.com/antoniovho/artificial-analysis-leaderboards/main';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' ? (v as Obj) : {});

/** Tolerates the current free shape, the legacy v2 shape and the mirror's shape. */
export function toRecord(raw: Obj): AARecord | null {
  const name = typeof raw.name === 'string' ? raw.name : null;
  if (!name) return null;
  const ev = obj(raw.evaluations);
  const pricing = obj(raw.pricing);
  const perf = obj(raw.performance);
  const creator = obj(raw.creator ?? raw.model_creator);
  const licensing = obj(raw.licensing);
  const pick = (...vals: unknown[]) => {
    for (const v of vals) {
      const n = num(v);
      if (n !== null) return n;
    }
    return null;
  };
  const license = String(licensing.license_type ?? licensing.type ?? licensing.license ?? '').toLowerCase();
  const open = license ? !/proprietary|closed/.test(license) : typeof raw.huggingface_url === 'string' && raw.huggingface_url ? true : null;
  return {
    slug: String(raw.slug ?? raw.id ?? name),
    name,
    vendor: String(creator.name ?? 'Unknown'),
    releaseDate: typeof raw.release_date === 'string' ? raw.release_date : null,
    open,
    codingIndex: pick(ev.artificial_analysis_coding_index, ev.coding_index),
    agenticIndex: pick(ev.artificial_analysis_agentic_index, ev.agentic_index),
    intelligenceIndex: pick(ev.artificial_analysis_intelligence_index, ev.intelligence_index),
    priceInput: pick(pricing.price_1m_input_tokens),
    priceOutput: pick(pricing.price_1m_output_tokens),
    speed: pick(perf.median_output_tokens_per_second, raw.median_output_tokens_per_second),
    ttfa: pick(perf.median_time_to_first_answer_token_seconds, raw.median_time_to_first_answer_token, perf.median_time_to_first_token_seconds, raw.median_time_to_first_token_seconds),
  };
}

function extractList(body: unknown): Obj[] {
  const b = obj(body);
  const list = Array.isArray(body) ? body : Array.isArray(b.data) ? b.data : Array.isArray(b.models) ? b.models : [];
  return list.map(obj);
}

async function fromApi(key: string): Promise<Obj[]> {
  const headers = { 'x-api-key': key };
  const all: Obj[] = [];
  // The free endpoint paginates (200/page). Cap pages: the free tier allows few requests a day.
  for (let page = 1; page <= 8; page++) {
    const body = await getJSON(`${API}?page=${page}&page_size=200`, headers, 2);
    const items = extractList(body);
    all.push(...items);
    const pg = obj(obj(body).pagination);
    const hasMore = pg.has_more === true || (num(pg.total_pages) ?? 0) > page;
    if (!hasMore || items.length === 0) break;
  }
  return all;
}

async function fromLegacyApi(key: string): Promise<Obj[]> {
  return extractList(await getJSON(LEGACY_API, { 'x-api-key': key }, 2));
}

async function fromMirror(): Promise<{ items: Obj[]; date: string }> {
  const latest = obj(await getJSON(`${MIRROR}/data/latest.json`));
  const path = String(latest.path ?? `data/${latest.date}`);
  const body = await getJSON(`${MIRROR}/${path}/llms.json`);
  return { items: extractList(body), date: String(latest.date ?? '') };
}

export async function fetchArtificialAnalysis(): Promise<AAResult> {
  const key = process.env.AA_API_KEY?.trim();
  const errors: string[] = [];
  const done = (items: Obj[], via: string): AAResult => ({
    records: items.map(toRecord).filter((r): r is AARecord => r !== null),
    via,
    fetchedAt: new Date().toISOString(),
  });

  if (key) {
    try {
      return done(await fromApi(key), 'Artificial Analysis API v2 (free)');
    } catch (e) {
      errors.push(`free endpoint: ${(e as Error).message}`);
    }
    try {
      return done(await fromLegacyApi(key), 'Artificial Analysis API v2 (legacy)');
    } catch (e) {
      errors.push(`legacy endpoint: ${(e as Error).message}`);
    }
  } else {
    errors.push('AA_API_KEY not set');
  }
  try {
    const { items, date } = await fromMirror();
    console.warn(`[aa] using public mirror (${errors.join('; ')})`);
    return done(items, `Artificial Analysis API v2 (free) via daily mirror ${date}`);
  } catch (e) {
    errors.push(`mirror: ${(e as Error).message}`);
  }
  throw new Error(errors.join(' | '));
}
