import type { Effort } from './types.ts';

export interface StandardConfig {
  fallback: Effort[];
  rules: { vendor: string; prefer: Effort[] }[];
  overrides: Record<string, Effort>;
}

/** Picks the provider-default effort among the efforts available for one family. */
export function pickStandard(familyKey: string, vendor: string, available: Effort[], cfg: StandardConfig): Effort | null {
  if (available.length === 0) return null;
  if (available.length === 1) return available[0];
  const override = cfg.overrides[familyKey];
  if (override && available.includes(override)) return override;
  const rule = cfg.rules.find((r) => r.vendor.toLowerCase() === vendor.toLowerCase());
  for (const e of [...(rule?.prefer ?? []), ...cfg.fallback]) {
    if (available.includes(e)) return e;
  }
  return available[0];
}
