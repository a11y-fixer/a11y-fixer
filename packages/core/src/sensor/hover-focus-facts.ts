// Runtime sensor — the raw observation ("facts") for WCAG 1.4.13 (Content on
// Hover or Focus): when hovering a trigger or moving keyboard focus to it reveals
// ADDITIONAL content (a tooltip / popover), is that content dismissable (Esc
// without moving pointer/focus), hoverable (the pointer can move onto it without
// it vanishing), and persistent (it stays until hover/focus is removed or it is
// dismissed)? Like the other sensors, the driver (headless Chrome) is UNTRUSTED
// and ships FACTS ONLY — hashes + booleans, never a verdict; one pure
// `judgeHoverFocus` turns facts into a verdict, and the backend re-runs it to
// mint the signed claim.
//
// Two hard rules, identical to the other sensors:
//  - PII/robustness (A8): trigger identity travels as a sha-256 hash only, never
//    the verbatim markup/text. We record only whether the three properties held,
//    never the revealed content itself.
//  - Determinism (A5): two runs over the same page must hash identically, so the
//    target list is sorted before it enters the evidence blob.
import { hashText } from './facts.js';

export { hashText };

/** The WCAG criterion this sensor observes (Level AA). */
export const HOVER_FOCUS_CRITERION = '1.4.13';

/**
 * One trigger that REVEALED additional content on hover or focus. Only triggers
 * that actually surfaced new content become observations — a trigger that reveals
 * nothing is not in scope for 1.4.13 and is never recorded, so the sensor never
 * fabricates content to judge.
 */
export interface HoverTarget {
  /** Hashed structural signature of the trigger — PII-safe stable identity. */
  sigHash: string;
  /** How the content was revealed: pointer hover or keyboard focus. */
  via: 'hover' | 'focus';
  /**
   * True when the revealed content could be dismissed with Escape WITHOUT moving
   * the pointer or keyboard focus. False ⇒ the litigated "not dismissable" failure.
   */
  dismissable: boolean;
  /**
   * True when the pointer could move onto the revealed content and it stayed
   * visible (the content is "hoverable"). False ⇒ content vanished when the user
   * tried to reach it.
   */
  hoverable: boolean;
  /**
   * True when the revealed content stayed visible while the hover/focus was
   * maintained (not auto-dismissed on a timer). False ⇒ the "not persistent"
   * failure.
   */
  persistent: boolean;
}

/**
 * The raw observation of one page's hover/focus pass. NO verdict field: pass/fail
 * is derived by `judgeHoverFocus`, in the driver (CI conclusion) and again in the
 * backend (signed claim).
 */
export interface HoverFocusFacts {
  /** Redacted route label this page was observed at — evidence only. */
  routeLabel: string;
  /**
   * True when candidate triggers were enumerated AND at least one was probed
   * (hover/focus actually attempted); false ⇒ not-evaluated (A4).
   */
  settled: boolean;
  /** One entry per trigger that REVEALED content during the probe. */
  targets: HoverTarget[];
}

/** Stable sort key for a target — so observation order can't perturb the hash. */
function targetKey(t: HoverTarget): string {
  return `${t.sigHash}\u0000${t.via}\u0000${t.dismissable}\u0000${t.hoverable}\u0000${t.persistent}`;
}

/**
 * Canonicalize facts for hashing: sort the target list deterministically so two
 * runs over a structurally identical page produce byte-identical evidence (A5).
 */
export function canonicalizeHoverFocusFacts(facts: HoverFocusFacts): HoverFocusFacts {
  return {
    ...facts,
    targets: [...facts.targets].sort((a, b) => targetKey(a).localeCompare(targetKey(b))),
  };
}
