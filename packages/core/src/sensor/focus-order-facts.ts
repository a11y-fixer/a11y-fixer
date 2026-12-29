// Runtime sensor — the raw observation ("facts") for WCAG 2.4.3 (Focus Order):
// does keyboard focus move through a page in an order that matches the visual
// (geometric) reading order? This is the third runtime producer, the structural
// twin of the 2.4.7 focus-visible sensor (focus-visible-facts.ts): the driver
// (headless Chrome) is UNTRUSTED and ships FACTS ONLY — a hashed identity plus
// geometry, never a verdict; one pure `judgeFocusOrder` turns facts into a
// verdict, and the backend re-runs it to mint the signed claim.
//
// Two hard rules, identical to the other sensors:
//  - PII/robustness (A8): element identity travels as a sha-256 hash only, never
//    the verbatim markup/text. Geometry (x/y/width/height) is layout data, not
//    user content, so — like the 2.4.7 style tokens — it ships raw.
//  - Determinism (A5): two runs over the same page must hash identically. The
//    observer pins a fixed viewport and this module rounds coords to integer px,
//    so geometry is byte-stable.
//
// ONE deliberate divergence from the 2.4.7 template: there, target order is
// irrelevant so canonicalization SORTS the targets. Here the TAB ORDER *is* the
// signal, so targets are kept in observation order and never reordered.
import { hashText } from './facts.js';

export { hashText };

/**
 * One keyboard-focusable element's focus-order observation, captured in tab
 * order. Geometry is the element's `getBoundingClientRect` at a fixed viewport.
 */
export interface FocusOrderTarget {
  /** Hashed structural signature of the element — PII-safe stable identity. */
  sigHash: string;
  /** Left edge (px). */
  x: number;
  /** Top edge (px). */
  y: number;
  /** Rendered width (px). */
  width: number;
  /** Rendered height (px). */
  height: number;
}

/**
 * The raw observation of one page's keyboard-focus pass, targets in TAB ORDER.
 * NO verdict field: pass/fail is derived by `judgeFocusOrder`, in the driver (CI
 * conclusion) and again in the backend (signed claim).
 */
export interface FocusOrderFacts {
  /** Redacted route label this page was observed at — evidence only. */
  routeLabel: string;
  /** True when ≥2 focusables were reached by keyboard; false ⇒ not-evaluated (A4). */
  settled: boolean;
  /** One entry per keyboard-focusable element reached, IN TAB ORDER. */
  targets: FocusOrderTarget[];
}

/** Row-band tolerance (px): vertical movement within this band is "same row". */
export const FOCUS_ORDER_BAND = 24;

/** Fraction of tab transitions that may regress before the page is judged a fail. */
export const FOCUS_ORDER_TOLERANCE = 0.15;

/** The element's vertical center — the coordinate reading order is judged on. */
export function verticalCenter(t: FocusOrderTarget): number {
  return t.y + t.height / 2;
}

/**
 * Count the tab transitions that REGRESS the visual reading order: a transition
 * where the next focused element's vertical center sits more than `band` px
 * ABOVE the current one — i.e. keyboard focus jumps back UP the page, the
 * canonical 2.4.3 failure (e.g. a sidebar/modal tabbed after lower content).
 *
 * Only vertical back-jumps are counted. Horizontal / within-row reordering is
 * ignored on purpose: left/right order is legitimately ambiguous (RTL, flex,
 * multi-column) and flagging it produces false fails (A4). Pure arithmetic,
 * ReDoS-safe.
 */
export function countFocusOrderRegressions(targets: FocusOrderTarget[], band: number): number {
  let regressions = 0;
  for (let i = 1; i < targets.length; i++) {
    if (verticalCenter(targets[i - 1]) - verticalCenter(targets[i]) > band) regressions++;
  }
  return regressions;
}

/**
 * Canonicalize facts for hashing: round every coordinate to integer px so
 * sub-pixel rendering jitter can't perturb the hash (A5). Order-PRESERVING — the
 * tab sequence is the signal and must not be sorted away (unlike the 2.4.7 twin).
 */
export function canonicalizeFocusOrderFacts(facts: FocusOrderFacts): FocusOrderFacts {
  return {
    ...facts,
    targets: facts.targets.map(t => ({
      sigHash: t.sigHash,
      x: Math.round(t.x),
      y: Math.round(t.y),
      width: Math.round(t.width),
      height: Math.round(t.height),
    })),
  };
}
