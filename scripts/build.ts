import { arenaCandidates, familyKey, parseDisplayName } from '../src/lib/effort.ts';
import { pickStandard, type StandardConfig } from '../src/lib/standard.ts';
import type { AAScores, ArenaAgentScore, ArenaScore, Effort, ModelEntry } from '../src/lib/types.ts';
import type { AARecord } from './sources/aa.ts';
import type { ArenaRecord } from './sources/arena.ts';

export interface AliasConfig {
  aliases: Record<string, { family: string; effort?: Effort }>;
  maxIsModelName: string[];
}

interface Variant {
  effort: Effort;
  explicit: boolean;
  note: string | null;
  releaseDate: string | null;
  open: boolean | null;
  aa: AAScores | null;
  arenaCode: ArenaScore | null;
  arenaAgent: ArenaAgentScore | null;
}

interface Family {
  key: string;
  display: string;
  vendor: string;
  variants: Map<Effort, Variant>;
}

const blended = (i: number | null, o: number | null) => (i !== null && o !== null ? Math.round(((3 * i + o) / 4) * 1000) / 1000 : null);

function toScores(r: AARecord): AAScores {
  return {
    slug: r.slug,
    name: r.name,
    codingIndex: r.codingIndex,
    agenticIndex: r.agenticIndex,
    intelligenceIndex: r.intelligenceIndex,
    priceInput: r.priceInput,
    priceOutput: r.priceOutput,
    priceBlended: blended(r.priceInput, r.priceOutput),
    speed: r.speed,
    ttfa: r.ttfa,
  };
}

const filled = (s: AAScores) => [s.codingIndex, s.agenticIndex, s.intelligenceIndex, s.priceInput, s.speed].filter((v) => v !== null).length;

/** Models newer than this many days are kept even before AA publishes their Coding Index. */
const RECENT_DAYS = 180;

export function buildModels(aa: AARecord[], arenaCode: ArenaRecord[], arenaAgent: ArenaRecord[], std: StandardConfig, alias: AliasConfig, now = new Date()): ModelEntry[] {
  const families = new Map<string, Family>();
  const untagged: { fam: Family; v: Variant }[] = [];
  /** Adds a variant; on a clash keeps the one with more (and better) data. */
  const put = (fam: Family, v: Variant) => {
    const prev = fam.variants.get(v.effort)?.aa;
    if (prev && v.aa && filled(prev) >= filled(v.aa) && (prev.codingIndex ?? -1) >= (v.aa.codingIndex ?? -1)) return;
    fam.variants.set(v.effort, v);
  };
  const recentCutoff = new Date(now.getTime() - RECENT_DAYS * 86_400_000).toISOString().slice(0, 10);

  // 1. Artificial Analysis: models with a coding-relevant score, plus recent
  //    releases whose coding evaluation hasn't been published yet.
  for (const r of aa) {
    const coding = r.codingIndex !== null || r.agenticIndex !== null;
    const recent = r.intelligenceIndex !== null && !!r.releaseDate && r.releaseDate >= recentCutoff;
    if (!coding && !recent) continue;
    const p = parseDisplayName(r.name);
    let fam = families.get(p.familyKey);
    if (!fam) {
      fam = { key: p.familyKey, display: p.family, vendor: r.vendor, variants: new Map() };
      families.set(p.familyKey, fam);
    }
    const v: Variant = { effort: p.effort, explicit: p.explicit, note: p.note, releaseDate: r.releaseDate, open: r.open, aa: toScores(r), arenaCode: null, arenaAgent: null };
    // Untagged names are placed after all explicit ones (see below).
    if (!p.explicit) untagged.push({ fam, v });
    else put(fam, v);
  }

  // An untagged sibling of an explicit "(Reasoning)" variant is the non-reasoning one.
  for (const { fam, v } of untagged) {
    const d = fam.variants.get('default');
    put(fam, d?.explicit ? { ...v, effort: 'none' } : v);
  }

  // 2. Arena: resolve each entry to a family + effort.
  const pending: { fam: Family; kind: 'code' | 'agent'; rec: ArenaRecord }[] = [];
  const attach = (v: Variant, kind: 'code' | 'agent', rec: ArenaRecord) => {
    if (kind === 'code') {
      if (v.arenaCode && (v.arenaCode.votes ?? 0) >= (rec.votes ?? 0)) return;
      v.arenaCode = { score: rec.score, ci: rec.ci, votes: rec.votes, rank: rec.rank, name: rec.model };
    } else {
      if (v.arenaAgent && (v.arenaAgent.sessions ?? 0) >= (rec.votes ?? 0)) return;
      v.arenaAgent = { score: rec.score, ci: rec.ci, sessions: rec.votes, rank: rec.rank, name: rec.model, dimensions: rec.dimensions ?? [] };
    }
    if (v.open === null && rec.license) v.open = rec.license === 'open';
  };

  const resolve = (rec: ArenaRecord) => {
    const a = alias.aliases[rec.model];
    if (a) {
      const key = familyKey(a.family);
      return { key, family: a.family, effort: a.effort ?? 'default', explicit: !!a.effort };
    }
    const lower = rec.model.toLowerCase();
    const cands = arenaCandidates(rec.model).filter((c) => !(c.suffix === 'max' && alias.maxIsModelName.some((p) => lower.startsWith(p))));
    const hit = cands.find((c) => families.has(c.familyKey)) ?? cands[0];
    return { key: hit.familyKey, family: hit.family, effort: hit.effort, explicit: hit.explicit };
  };

  for (const [kind, list] of [['code', arenaCode], ['agent', arenaAgent]] as const) {
    for (const rec of list) {
      const r = resolve(rec);
      let fam = families.get(r.key);
      if (!fam) {
        fam = { key: r.key, display: r.family, vendor: rec.vendor ?? 'Unknown', variants: new Map() };
        families.set(r.key, fam);
      }
      if (!r.explicit && !fam.variants.has(r.effort) && fam.variants.size > 0) {
        // Untagged Arena name for a model AA lists per effort: it is the default config.
        pending.push({ fam, kind, rec });
        continue;
      }
      let v = fam.variants.get(r.effort);
      if (!v) {
        v = { effort: r.effort, explicit: r.explicit, note: null, releaseDate: null, open: null, aa: null, arenaCode: null, arenaAgent: null };
        fam.variants.set(r.effort, v);
      }
      attach(v, kind, rec);
    }
  }

  // 3. Standard effort per family, then place untagged Arena entries on it.
  const standard = new Map<string, Effort | null>();
  for (const fam of families.values()) standard.set(fam.key, pickStandard(fam.key, fam.vendor, [...fam.variants.keys()], std));
  for (const { fam, kind, rec } of pending) {
    const e = standard.get(fam.key);
    const v = e ? fam.variants.get(e) : undefined;
    if (v) attach(v, kind, rec);
  }

  // 4. Flatten.
  const out: ModelEntry[] = [];
  for (const fam of families.values()) {
    const std = standard.get(fam.key);
    const famRelease = [...fam.variants.values()].map((v) => v.releaseDate).filter(Boolean).sort().at(-1) ?? null;
    for (const v of fam.variants.values()) {
      out.push({
        id: `${fam.key}--${v.effort}`,
        family: fam.display,
        familyKey: fam.key,
        vendor: fam.vendor,
        effort: v.effort,
        isStandard: v.effort === std,
        onlyVariant: fam.variants.size === 1,
        open: v.open,
        releaseDate: v.releaseDate ?? famRelease,
        note: v.note,
        aa: v.aa,
        arenaCode: v.arenaCode,
        arenaAgent: v.arenaAgent,
      });
    }
  }
  return out.sort((a, b) => (b.aa?.codingIndex ?? -1) - (a.aa?.codingIndex ?? -1) || a.id.localeCompare(b.id));
}
