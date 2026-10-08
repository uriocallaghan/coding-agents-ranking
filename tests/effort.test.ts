import { describe, expect, it } from 'vitest';
import { arenaCandidates, familyKey, parseDisplayName, prettifySlug } from '../src/lib/effort.ts';

describe('parseDisplayName', () => {
  it.each([
    ['Claude Fable 5.1 (High, Default Fallback)', 'Claude Fable 5.1', 'high', 'Default Fallback'],
    ['Claude Fable 5 (Max, Opus 4.8 Fallback)', 'Claude Fable 5', 'max', 'Opus 4.8 Fallback'],
    ['GPT-5.6 Sol (Xhigh)', 'GPT-5.6 Sol', 'xhigh', null],
    ['Claude Sonnet 5 (Non-reasoning, High)', 'Claude Sonnet 5', 'none', null],
    ['Claude Sonnet 4.6 (Adaptive Reasoning, Max Effort)', 'Claude Sonnet 4.6', 'max', null],
    ['Kimi K2.6 (Reasoning)', 'Kimi K2.6', 'default', null],
    ['Quasar 438B (Max, Based on GLM-5.2)', 'Quasar 438B', 'max', 'Based on GLM-5.2'],
    ['Qwen3.8 Max (0902)', 'Qwen3.8 Max (0902)', 'default', null],
    ['Qwen3.8 Max', 'Qwen3.8 Max', 'default', null],
    ["Gemini 2.5 Pro Preview (Mar' 25)", "Gemini 2.5 Pro Preview (Mar' 25)", 'default', null],
    ['muse-spark-1.3 (xHigh)', 'muse-spark-1.3', 'xhigh', null],
  ])('%s', (name, family, effort, note) => {
    const p = parseDisplayName(name);
    expect(p.family).toBe(family);
    expect(p.effort).toBe(effort);
    expect(p.note).toBe(note);
  });
});

describe('familyKey', () => {
  it('unifies display names and slugs', () => {
    expect(familyKey('GPT-6 Astra')).toBe(familyKey('gpt-6-astra'));
    expect(familyKey('Qwen3.8-Flash-Next')).toBe(familyKey('qwen3.8-flash-next'));
    expect(familyKey('Claude Opus 5')).toBe('claude-opus-5');
    expect(familyKey('claude-opus-4-5-20251101')).toBe('claude-opus-4-5');
  });
});

describe('arenaCandidates', () => {
  it('prefers the stripped effort suffix, then the literal name', () => {
    const c = arenaCandidates('claude-opus-5-max');
    expect(c[0]).toMatchObject({ familyKey: 'claude-opus-5', effort: 'max' });
    expect(c[1]).toMatchObject({ familyKey: 'claude-opus-5-max', effort: 'default' });
  });
  it('reads display-style names', () => {
    expect(arenaCandidates('GPT 6 Astra (Max)')[0]).toMatchObject({ familyKey: 'gpt-6-astra', effort: 'max' });
  });
  it('leaves names without a suffix alone', () => {
    expect(arenaCandidates('hy4-preview')).toHaveLength(1);
  });
});

describe('prettifySlug', () => {
  it('formats arena slugs', () => {
    expect(prettifySlug('claude-opus-5.5')).toBe('Claude Opus 5.5');
    expect(prettifySlug('gpt-6.1-sol')).toBe('GPT-6.1 Sol');
    expect(prettifySlug('Claude Opus 5')).toBe('Claude Opus 5');
  });
});
