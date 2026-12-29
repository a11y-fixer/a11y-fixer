import { describe, it, expect } from 'vitest';
import {
  canonicalizeKeyboardTrapFacts,
  type KeyboardTrapFacts,
} from './no-keyboard-trap-facts.js';

describe('canonicalizeKeyboardTrapFacts', () => {
  it('sorts the confined-subset hash list so observation order cannot perturb the hash', () => {
    const a: KeyboardTrapFacts = {
      routeLabel: '/app',
      settled: true,
      focusableCount: 4,
      confinement: { cycleSigHashes: ['c', 'a', 'b'], escapedByShiftTab: false, escapedByEscape: false },
    };
    const b: KeyboardTrapFacts = {
      ...a,
      confinement: { cycleSigHashes: ['b', 'c', 'a'], escapedByShiftTab: false, escapedByEscape: false },
    };
    const ca = canonicalizeKeyboardTrapFacts(a);
    expect(ca.confinement?.cycleSigHashes).toEqual(['a', 'b', 'c']);
    expect(JSON.stringify(ca)).toBe(JSON.stringify(canonicalizeKeyboardTrapFacts(b)));
  });

  it('is a no-op when there is no confinement', () => {
    const f: KeyboardTrapFacts = {
      routeLabel: '/app',
      settled: true,
      focusableCount: 2,
      confinement: null,
    };
    expect(canonicalizeKeyboardTrapFacts(f)).toEqual(f);
  });
});
