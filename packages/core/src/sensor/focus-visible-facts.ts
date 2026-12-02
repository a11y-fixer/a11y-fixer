// Runtime sensor — the raw observation ("facts") for WCAG 2.4.7 (Focus Visible):
// does every keyboard-focusable element on a page show a VISIBLE focus indicator
// when it receives focus? This is the second runtime producer, the structural
// twin of the 4.1.3 route-change sensor (facts.ts): the driver (headless Chrome)
// is UNTRUSTED and ships FACTS ONLY — booleans + hashes, never a verdict and
// never a style string verbatim; one pure `judgeFocusVisible` turns facts into a
// verdict, and the backend re-runs it to mint the signed claim.
//
// Two hard rules, identical to the 4.1.3 sensor:
//  - PII/robustness (A8): element identity travels as a salted-free sha-256 hash
//    only, never the verbatim markup/text.
//  - Determinism (A5): two runs over the same page must hash identically, so the
//    target list is sorted before it enters the evidence blob.
import { hashText } from './facts.js';

export { hashText };

/**
 * The computed-style subset that decides whether a focus indicator is visible.
 * Captured by the driver with `getComputedStyle` in BOTH the unfocused and
 * focused state; the delta between them is what proves an indicator exists. Raw
 * strings never leave the page unhashed EXCEPT these style tokens, which carry no
 * user data (they are CSS values, not content).
 */
export interface FocusStyleProps {
  outlineStyle: string;
  outlineWidth: string;
  outlineColor: string;
  boxShadow: string;
  borderTopWidth: string;
  borderTopColor: string;
  backgroundColor: string;
}

/** One keyboard-focusable element's focus-indicator observation. */
export interface FocusTarget {
  /** Hashed structural signature of the element — PII-safe stable identity. */
  sigHash: string;
  /** True when a visible focus-indicator delta was observed on focus. */
  hasIndicator: boolean;
}

/**
 * The raw observation of one page's keyboard-focus pass. NO verdict field:
 * pass/fail is derived by `judgeFocusVisible`, in the driver (CI conclusion) and
 * again in the backend (signed claim).
 */
export interface FocusVisibleFacts {
  /** Redacted route label this page was observed at — evidence only. */
  routeLabel: string;
  /** True when the focusable set was fully enumerated; false ⇒ not-evaluated (A4). */
  settled: boolean;
  /** One entry per keyboard-focusable element reached, in observation order. */
  targets: FocusTarget[];
}

/** A visible outline: a non-`none` style with a positive width. */
function visibleOutline(s: FocusStyleProps): boolean {
  return s.outlineStyle !== 'none' && s.outlineStyle !== '' && parseFloat(s.outlineWidth || '0') > 0;
}

/**
 * Did a VISIBLE focus indicator appear on focus — i.e. did the computed style
 * change in a way a sighted keyboard user would perceive as focus? True when, vs
 * the unfocused state, the focused state newly shows an outline, or changes its
 * box-shadow (to non-`none`), border, or background. An always-on outline (same
 * in both states) is NOT a focus indicator — a delta is required. Pure; string
 * compares only, ReDoS-safe.
 */
export function hasVisibleIndicatorDelta(
  unfocused: FocusStyleProps,
  focused: FocusStyleProps,
): boolean {
  if (visibleOutline(focused) && !visibleOutline(unfocused)) return true;
  if (focused.boxShadow !== unfocused.boxShadow && focused.boxShadow !== 'none') return true;
  if (
    focused.borderTopWidth !== unfocused.borderTopWidth ||
    focused.borderTopColor !== unfocused.borderTopColor
  ) {
    return true;
  }
  if (focused.backgroundColor !== unfocused.backgroundColor) return true;
  return false;
}

/** Stable sort key for a target — so observation order can't perturb the hash. */
function targetKey(t: FocusTarget): string {
  return `${t.sigHash}\u0000${t.hasIndicator}`;
}

/**
 * Canonicalize facts for hashing: sort the target list deterministically so two
 * runs over a structurally identical page produce byte-identical evidence (A5).
 */
export function canonicalizeFocusVisibleFacts(facts: FocusVisibleFacts): FocusVisibleFacts {
  return {
    ...facts,
    targets: [...facts.targets].sort((a, b) => targetKey(a).localeCompare(targetKey(b))),
  };
}
