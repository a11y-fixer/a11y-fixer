// The 2.4.3 judge — the single pure function that turns raw focus-order facts
// into a verdict. Like the 2.4.7 judge, it is the ONLY place pass/fail is decided
// and it runs twice: in the driver (CI check conclusion) and in the backend (to
// mint the signed claim), so the fast signal and the authoritative claim can
// never disagree.
import {
  countFocusOrderRegressions,
  FOCUS_ORDER_BAND,
  FOCUS_ORDER_TOLERANCE,
  type FocusOrderFacts,
} from './focus-order-facts.js';

/** The verdict the judge may return. Never a guessed pass: ambiguity is not-evaluated. */
export type FocusOrderObservation = 'pass' | 'fail' | 'not-evaluated';

/**
 * Judge one page's keyboard-focus pass against WCAG 2.4.3 (Focus Order):
 *  - `not-evaluated` when the pass never settled, or fewer than two focusables
 *    were reached — there is no order to assess, so we assert nothing (A4);
 *  - `fail` when the tab order regresses the visual reading order *meaningfully*:
 *    at least one vertical back-jump AND the regressing fraction of transitions
 *    exceeds the tolerance, so a lone stray jump on a long page stays a pass;
 *  - `pass` otherwise.
 */
export function judgeFocusOrder(facts: FocusOrderFacts): FocusOrderObservation {
  if (!facts.settled) return 'not-evaluated';
  if (facts.targets.length < 2) return 'not-evaluated';
  const regressions = countFocusOrderRegressions(facts.targets, FOCUS_ORDER_BAND);
  const transitions = facts.targets.length - 1;
  if (regressions >= 1 && regressions / transitions > FOCUS_ORDER_TOLERANCE) return 'fail';
  return 'pass';
}
