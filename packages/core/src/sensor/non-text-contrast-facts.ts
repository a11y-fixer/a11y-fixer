// Runtime sensor — the raw observation ("facts") for WCAG 1.4.11 (Non-text
// Contrast): do a page's UI components, focus indicators, and graphical objects
// meet the 3:1 contrast threshold against their adjacent colors? Like the 2.4.7
// focus-visible sensor, the driver (headless Chrome) is UNTRUSTED and ships FACTS
// ONLY — hashes + a measured ratio + a boolean, never a verdict; one pure
// `judgeNonTextContrast` turns facts into a verdict, and the backend re-runs it
// to mint the signed claim.
//
// Two hard rules, identical to the other sensors:
//  - PII/robustness (A8): element identity travels as a sha-256 hash only, never
//    the verbatim markup/text. Measured contrast ratios are plain numbers derived
//    from CSS color tokens and carry no user data.
//  - Determinism (A5): two runs over the same page must hash identically, so the
//    target list is sorted before it enters the evidence blob.
import { hashText } from './facts.js';

export { hashText };

/** The WCAG 1.4.11 non-text contrast threshold (Level AA). */
export const NON_TEXT_CONTRAST_THRESHOLD = 3;

/** Which kind of non-text element a target measures. */
export type NonTextTargetKind = 'control' | 'focus-indicator' | 'graphical';

/**
 * One measured non-text element. Only confidently-measured elements become
 * targets — anything with an unparseable or semi-transparent color is excluded
 * upstream (never a fabricated fail). `ratio` is the measured WCAG contrast of
 * the element's distinguishing color against its adjacent color.
 */
export interface NonTextTarget {
  /** Hashed structural signature of the element — PII-safe stable identity. */
  sigHash: string;
  /** What the element is, so a fail can be explained. */
  kind: NonTextTargetKind;
  /** Measured contrast ratio [1, 21], rounded to 2dp for stable evidence. */
  ratio: number;
  /** True when `ratio >= NON_TEXT_CONTRAST_THRESHOLD`. */
  meets: boolean;
}

/**
 * The raw observation of one page's non-text-contrast pass. NO verdict field:
 * pass/fail is derived by `judgeNonTextContrast`, in the driver (CI conclusion)
 * and again in the backend (signed claim).
 */
export interface NonTextContrastFacts {
  /** Redacted route label this page was observed at — evidence only. */
  routeLabel: string;
  /** True when the page was observed and its elements enumerated; false ⇒ not-evaluated (A4). */
  settled: boolean;
  /** One entry per confidently-measured non-text element. */
  targets: NonTextTarget[];
}

/** True when a measured ratio clears the 3:1 non-text threshold. */
export function meetsThreshold(ratio: number): boolean {
  return ratio >= NON_TEXT_CONTRAST_THRESHOLD;
}

/** Stable sort key for a target — so observation order can't perturb the hash. */
function targetKey(t: NonTextTarget): string {
  return `${t.sigHash}\u0000${t.kind}\u0000${t.ratio}\u0000${t.meets}`;
}

/**
 * Canonicalize facts for hashing: sort the target list deterministically so two
 * runs over a structurally identical page produce byte-identical evidence (A5).
 */
export function canonicalizeNonTextContrastFacts(
  facts: NonTextContrastFacts,
): NonTextContrastFacts {
  return {
    ...facts,
    targets: [...facts.targets].sort((a, b) => targetKey(a).localeCompare(targetKey(b))),
  };
}
