import { describe, expect, it } from 'vitest';
import { buildModels } from '../scripts/build.ts';
import type { AARecord } from '../scripts/sources/aa.ts';
import type { ArenaRecord } from '../scripts/sources/arena.ts';
import type { StandardConfig } from '../src/lib/standard.ts';

const std: StandardConfig = {
  fallback: ['default', 'high', 'medium', 'max', 'xhigh', 'low', 'minimal', 'none'],
  rules: [
    { vendor: 'Anthropic', prefer: ['high'] },
    { vendor: 'OpenAI', prefer: ['medium'] },
  ],
  overrides: {},
};
const alias = { aliases: {}, maxIsModelName: ['qwen'] };

const aa = (name: string, vendor: string, codingIndex: number | null): AARecord => ({
  slug: name.toLowerCase().replace(/\W+/g, '-'),
  name,
  vendor,
  releaseDate: '2026-09-01',
  open: null,
  codingIndex,
  agenticIndex: null,
  intelligenceIndex: 50,
  priceInput: 4,
  priceOutput: 20,
  speed: 80,
  ttfa: 2,
});
const arena = (model: string, score: number, vendor = 'Anthropic'): ArenaRecord => ({ rank: 1, model, vendor, license: 'proprietary', score, ci: 5, votes: 1000 });

describe('buildModels', () => {
  const models = buildModels(
    [
      aa('Claude Opus 5 (Max)', 'Anthropic', 78),
      aa('Claude Opus 5 (High)', 'Anthropic', 76.5),
      aa('GPT-6 Astra (High)', 'OpenAI', 77.1),
      aa('GPT-6 Astra (Medium)', 'OpenAI', 76.7),
      aa('Qwen3.8 Max', 'Alibaba', 71.8),
      aa('Kimi K2.6 (Reasoning)', 'Kimi', 61.8),
      aa('Kimi K2.6', 'Kimi', 40),
    ],
    [arena('claude-opus-5-high', 1658), arena('qwen3.8-max', 1672, 'Alibaba'), arena('claude-opus-5.5-max', 1814)],
    [],
    std,
    alias,
    new Date('2026-10-08'),
  );
  const byId = Object.fromEntries(models.map((m) => [m.id, m]));

  it('marks the provider-default effort as standard', () => {
    expect(byId['claude-opus-5--high'].isStandard).toBe(true);
    expect(byId['claude-opus-5--max'].isStandard).toBe(false);
    expect(byId['gpt-6-astra--medium'].isStandard).toBe(true);
  });
  it('splits reasoning / non-reasoning siblings', () => {
    expect(byId['kimi-k2-6--default'].isStandard).toBe(true);
    expect(byId['kimi-k2-6--none'].aa?.codingIndex).toBe(40);
  });
  it('matches Arena entries to the right variant', () => {
    expect(byId['claude-opus-5--high'].arenaCode?.score).toBe(1658);
    expect(byId['claude-opus-5--max'].arenaCode).toBeNull();
    expect(byId['qwen3-8-max--default'].arenaCode?.score).toBe(1672);
  });
  it('keeps Arena-only models', () => {
    const m = byId['claude-opus-5-5--max'];
    expect(m.family).toBe('Claude Opus 5.5');
    expect(m.aa).toBeNull();
    expect(m.arenaCode?.score).toBe(1814);
  });
  it('computes the 3:1 blended price', () => {
    expect(byId['claude-opus-5--high'].aa?.priceBlended).toBe(8);
  });
});
