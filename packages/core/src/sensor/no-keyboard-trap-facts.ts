// Runtime sensor — the raw observation ("facts") for WCAG 2.1.2 (No Keyboard
// Trap): can a keyboard user, having tabbed into the page's focusable elements,
// always tab (or Shift+Tab / Escape) back OUT again — or does focus get confined
// to a proper subset with no keyboard way out? This is the third runtime producer,
// the structural twin of the 2.4.7 focus-visible sensor: the driver (headless
// Chrome) is UNTRUSTED and ships FACTS ONLY — booleans + hashes, never a verdict;
// one pure `judgeKeyboardTrap` turns facts into a verdict, and the backend re-runs
// it to mint the signed claim.
//
// Two hard rules, identical to the other sensors:
//  - PII/robustness (A8): element identity travels as a salted-free sha-256 hash
//    only, never the verbatim markup/text.
//  - Determinism (A5): two runs over the same page must hash identically, so the
//    confined-subset hash list is sorted before it enters the evidence blob.
import { hashText } from './facts.js';

export { hashText };

/**
 * What a confined forward-Tab cycle looks like once observed. A keyboard trap is
 * NOT "focus loops back to the first element" (that is normal tab wrap) — it is
 * focus confined to a PROPER SUBSET of the page's focusables, with the remaining
 * elements unreachable by Tab. Present only when such confinement was detected;
 * `null` means forward tabbing reached the full focusable set / wrapped cleanly.
 */
export interface KeyboardTrapConfinement {
  /** Hashed structural signatures of the confined subset — PII-safe evidence, sorted (A5). */
  cycleSigHashes: string[];
  /** True when Shift+Tab from inside the subset moved focus OUTSIDE it (escape works). */
  escapedByShiftTab: boolean;
  /** True when Escape from inside the subset moved focus OUTSIDE it (escape works). */
  escapedByEscape: boolean;
}

/**
 * The raw observation of one page's keyboard-trap pass. NO verdict field: pass/fail
 * is derived by `judgeKeyboardTrap`, in the driver (CI conclusion) and again in the
 * backend (signed claim).
 */
export interface KeyboardTrapFacts {
  /** Redacted route label this page was observed at — evidence only. */
  routeLabel: string;
  /** True when the focusable set was enumerated AND the Tab walk ran; false ⇒ not-evaluated (A4). */
  settled: boolean;
  /** Count of keyboard-focusable elements found on the page. */
  focusableCount: number;
  /** The confined forward-Tab subset, or null when focus traversed cleanly. */
  confinement: KeyboardTrapConfinement | null;
}

/**
 * Canonicalize facts for hashing: sort the confined-subset hash list so two runs
 * over a structurally identical page produce byte-identical evidence (A5).
 */
export function canonicalizeKeyboardTrapFacts(facts: KeyboardTrapFacts): KeyboardTrapFacts {
  if (facts.confinement === null) return facts;
  return {
    ...facts,
    confinement: {
      ...facts.confinement,
      cycleSigHashes: [...facts.confinement.cycleSigHashes].sort((a, b) => a.localeCompare(b)),
    },
  };
}
