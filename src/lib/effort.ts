import type { Effort } from './types.ts';

/** Display order, lowest to highest effort. `default` sits mid-scale: reasoning on, level unspecified. */
export const EFFORT_ORDER: Effort[] = ['none', 'minimal', 'low', 'medium', 'default', 'high', 'xhigh', 'max'];

export const EFFORT_LABEL: Record<Effort, string> = {
  none: 'No reasoning',
  minimal: 'Minimal',
  low: 'Low',
  medium: 'Medium',
  default: 'Reasoning',
  high: 'High',
  xhigh: 'XHigh',
  max: 'Max',
};

export const effortRank = (e: Effort): number => EFFORT_ORDER.indexOf(e);

const LEVEL_WORDS: Record<string, Effort> = {
  minimal: 'minimal',
  low: 'low',
  medium: 'medium',
  med: 'medium',
  high: 'high',
  xhigh: 'xhigh',
  'x-high': 'xhigh',
  'extra high': 'xhigh',
  max: 'max',
  maximum: 'max',
};

/** Parses one comma-separated part of a parenthetical, e.g. "Max Effort", "Adaptive Reasoning", "Non-reasoning". */
function classifyPart(raw: string): { kind: 'level'; effort: Effort } | { kind: 'reasoning' } | { kind: 'none' } | { kind: 'note' } | { kind: 'keep' } {
  const p = raw.trim().toLowerCase().replace(/\s+/g, ' ');
  if (/^non[- ]?reasoning$/.test(p) || p === 'no thinking' || p === 'non-thinking') return { kind: 'none' };
  if (/^(adaptive |extended )?(reasoning|thinking)$/.test(p)) return { kind: 'reasoning' };
  const lvl = p.replace(/ effort$/, '').replace(/ reasoning$/, '');
  if (lvl in LEVEL_WORDS) return { kind: 'level', effort: LEVEL_WORDS[lvl] };
  if (/fallback|based on/.test(p)) return { kind: 'note' };
  return { kind: 'keep' };
}

export interface ParsedName {
  family: string;
  familyKey: string;
  effort: Effort;
  /** True when the effort was stated explicitly in the name */
  explicit: boolean;
  note: string | null;
}

/**
 * Splits a display name like "Claude Fable 5.1 (High, Default Fallback)" or
 * "Muse Spark 1.3 (xHigh)" into a family and an effort level. Only parenthetical
 * parts are considered effort, so "Qwen3.8 Max" keeps "Max" as part of its name.
 */
export function parseDisplayName(name: string): ParsedName {
  let effort: Effort | null = null;
  let reasoning = false;
  let none = false;
  const notes: string[] = [];

  const family = name
    .replace(/\(([^)]*)\)/g, (_m, inner: string) => {
      const kept: string[] = [];
      for (const part of inner.split(',')) {
        const c = classifyPart(part);
        if (c.kind === 'level') effort = c.effort;
        else if (c.kind === 'reasoning') reasoning = true;
        else if (c.kind === 'none') none = true;
        else if (c.kind === 'note') notes.push(part.trim());
        else if (part.trim()) kept.push(part.trim());
      }
      return kept.length ? `(${kept.join(', ')})` : '';
    })
    .replace(/\s+/g, ' ')
    .trim();

  const explicit = none || reasoning || effort !== null;
  const resolved: Effort = none ? 'none' : (effort ?? 'default');
  return { family, familyKey: familyKey(family), effort: resolved, explicit, note: notes.length ? notes.join(', ') : null };
}

/** Canonical matching key: lowercase alphanumeric tokens, version dots and dashes unified, build dates dropped. */
export function familyKey(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’']/g, '')
    .split(/[^a-z0-9]+/)
    .filter((t) => t && !/^\d{8}$/.test(t))
    .join('-');
}

const SUFFIX_EFFORT: Record<string, Effort> = {
  minimal: 'minimal',
  low: 'low',
  medium: 'medium',
  high: 'high',
  xhigh: 'xhigh',
  max: 'max',
  thinking: 'default',
  reasoning: 'default',
};

export interface NameCandidate {
  familyKey: string;
  family: string;
  effort: Effort;
  explicit: boolean;
  suffix: string | null;
}

/**
 * Arena names come as slugs ("claude-opus-5-max", "qwen3.8-max-0902") or display
 * names ("muse-spark-1.3 (xHigh)"). Returns the readings in order of preference:
 * the one with a trailing effort suffix stripped, then the literal one.
 */
export function arenaCandidates(raw: string): NameCandidate[] {
  if (raw.includes('(')) {
    const p = parseDisplayName(raw);
    return [{ familyKey: p.familyKey, family: prettifySlug(p.family), effort: p.effort, explicit: p.explicit, suffix: null }];
  }
  const parts = raw.trim().split(/[-_\s]+/);
  const out: NameCandidate[] = [];
  const last = parts[parts.length - 1]?.toLowerCase();
  if (parts.length > 1 && last in SUFFIX_EFFORT) {
    const stem = parts.slice(0, -1).join('-');
    out.push({ familyKey: familyKey(stem), family: prettifySlug(stem), effort: SUFFIX_EFFORT[last], explicit: true, suffix: last });
  }
  out.push({ familyKey: familyKey(raw), family: prettifySlug(raw), effort: 'default', explicit: false, suffix: null });
  return out;
}

const UPPER = new Set(['gpt', 'glm', 'llm', 'ai', 'mimo', 'gm', 'hy', 'vl', 'oss']);

/** "claude-opus-5.5" → "Claude Opus 5.5", "gpt-6-astra" → "GPT-6 Astra" */
export function prettifySlug(s: string): string {
  if (/[A-Z]/.test(s) && s.includes(' ')) return s;
  const words = s.split(/[-_\s]+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    const lw = w.toLowerCase();
    let pretty = UPPER.has(lw) ? lw.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1);
    if (lw === 'mimo') pretty = 'MiMo';
    // Join "GPT" + version with a dash, matching vendor style.
    if (i > 0 && out[out.length - 1] === 'GPT' && /^\d/.test(w)) {
      out[out.length - 1] = `GPT-${w}`;
      continue;
    }
    out.push(pretty);
  }
  return out.join(' ');
}
