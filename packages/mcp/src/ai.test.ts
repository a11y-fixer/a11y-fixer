import { describe, it, expect, afterEach, beforeEach } from 'vitest';
import { defaultLoadProposer } from './ai.js';

// The AI env vars resolveAIConfig reads; cleared/restored around each test.
const KEYS = ['A11Y_AI_PROVIDER', 'A11Y_AI_MODEL', 'A11Y_AI_API_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GOOGLE_GENERATIVE_AI_API_KEY'];
let saved: Record<string, string | undefined>;

beforeEach(() => {
  saved = {};
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
});

describe('defaultLoadProposer', () => {
  it('is unavailable (no guess) when no API key is set', async () => {
    const p = await defaultLoadProposer();
    expect(p.available).toBe(false);
    if (!p.available) expect(p.reason).toMatch(/No AI API key/);
  });

  it('is unavailable with a clear reason for an unsupported provider', async () => {
    process.env['A11Y_AI_PROVIDER'] = 'not-a-provider';
    const p = await defaultLoadProposer();
    expect(p.available).toBe(false);
    if (!p.available) expect(p.reason).toMatch(/Unsupported/i);
  });

  it('is available (provider + model) once a key is present', async () => {
    process.env['A11Y_AI_API_KEY'] = 'sk-test-dummy';
    const p = await defaultLoadProposer();
    expect(p.available).toBe(true);
    if (p.available) {
      expect(p.provider).toBe('anthropic');
      expect(p.model).toBeTruthy();
      expect(typeof p.generate).toBe('function');
    }
  });
});
