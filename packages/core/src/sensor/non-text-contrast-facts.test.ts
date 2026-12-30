import { describe, it, expect } from 'vitest';
import {
  meetsThreshold,
  canonicalizeNonTextContrastFacts,
  NON_TEXT_CONTRAST_THRESHOLD,
  type NonTextContrastFacts,
} from './non-text-contrast-facts.js';

describe('meetsThreshold', () => {
  it('passes at or above 3:1, fails below', () => {
    expect(NON_TEXT_CONTRAST_THRESHOLD).toBe(3);
    expect(meetsThreshold(3)).toBe(true);
    expect(meetsThreshold(4.5)).toBe(true);
    expect(meetsThreshold(2.99)).toBe(false);
  });
});

describe('canonicalizeNonTextContrastFacts', () => {
  it('sorts targets deterministically so order cannot perturb the hash (A5)', () => {
    const facts: NonTextContrastFacts = {
      routeLabel: '/app',
      settled: true,
      targets: [
        { sigHash: 'c', kind: 'graphical', ratio: 5, meets: true },
        { sigHash: 'a', kind: 'control', ratio: 2, meets: false },
        { sigHash: 'b', kind: 'focus-indicator', ratio: 4, meets: true },
      ],
    };
    const once = canonicalizeNonTextContrastFacts(facts);
    const twiceFromShuffle = canonicalizeNonTextContrastFacts({
      ...facts,
      targets: [facts.targets[1]!, facts.targets[2]!, facts.targets[0]!],
    });
    expect(JSON.stringify(once)).toBe(JSON.stringify(twiceFromShuffle));
    expect(once.targets.map(t => t.sigHash)).toEqual(['a', 'b', 'c']);
  });
});
