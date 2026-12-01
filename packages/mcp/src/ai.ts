// Optional, lazy access to the paid `@a11y-fixer/ai` package for `propose_alt_text`.
// Mirrors packages/cli/src/commands/fix.ts: `@a11y-fixer/ai` is an optional
// dependency, so a scan-only install never loads it. When it is absent, or no
// API key resolves, we return an honest "unavailable" reason — we NEVER guess
// alt text.
import type { A11yViolation } from '@a11y-fixer/core';
import type { AltTextProposal } from '@a11y-fixer/core/semantic';

export interface ProposerUnavailable {
  available: false;
  /** A human-readable reason (no key, package missing, provider error). */
  reason: string;
}

export interface Proposer {
  available: true;
  /** The provider + model actually in use, for the proposal's provenance line. */
  model: string;
  provider: string;
  generate(violations: readonly A11yViolation[]): Promise<AltTextProposal[]>;
}

export type LoadProposer = () => Promise<Proposer | ProposerUnavailable>;

/**
 * The default proposer loader. Dynamically imports `@a11y-fixer/ai`, resolves the
 * BYOK provider config from the environment (`A11Y_AI_*` / native key env vars),
 * and returns a `generate` bound to `generateAltTextProposals`.
 */
export const defaultLoadProposer: LoadProposer = async () => {
  let ai: typeof import('@a11y-fixer/ai');
  try {
    ai = await import('@a11y-fixer/ai');
  } catch {
    return {
      available: false,
      reason:
        'The optional "@a11y-fixer/ai" package is not installed. Install it (npm i @a11y-fixer/ai) to enable alt-text proposals.',
    };
  }

  let cfg;
  try {
    cfg = ai.resolveAIConfig();
  } catch (err) {
    return { available: false, reason: err instanceof Error ? err.message : String(err) };
  }
  if (!cfg.apiKey) {
    return {
      available: false,
      reason:
        'No AI API key is configured. Set A11Y_AI_API_KEY (or the provider-native key, e.g. ANTHROPIC_API_KEY) to enable alt-text proposals.',
    };
  }

  const provider = new ai.AISDKProvider(cfg);
  return {
    available: true,
    model: cfg.model,
    provider: cfg.provider,
    generate: (violations) => ai.generateAltTextProposals(violations, provider),
  };
};
