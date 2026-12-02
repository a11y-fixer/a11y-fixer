// The 2.4.7 judge — the single pure function that turns raw focus-visible facts
// into a verdict. Like the 4.1.3 judge, it is the ONLY place pass/fail is decided
// and it runs twice: in the driver (CI check conclusion) and in the backend (to
// mint the signed claim), so the fast signal and the authoritative claim can
// never disagree.
import type { FocusVisibleFacts } from './focus-visible-facts.js';

/** The verdict the judge may return. Never a guessed pass: ambiguity is not-evaluated. */
export type FocusVisibleObservation = 'pass' | 'fail' | 'not-evaluated';

/**
 * Judge one page's keyboard-focus pass against WCAG 2.4.7 (Focus Visible):
 *  - `not-evaluated` when the pass never settled, or there were NO focusable
 *    elements to observe — we assert nothing (never a guessed pass OR a false
 *    fail, A4);
 *  - `fail` when ANY keyboard-focusable element showed no visible focus-indicator
 *    delta — the litigated failure the sensor exists to catch;
 *  - `pass` when every focusable element showed a visible indicator.
 */
export function judgeFocusVisible(facts: FocusVisibleFacts): FocusVisibleObservation {
  if (!facts.settled) return 'not-evaluated';
  if (facts.targets.length === 0) return 'not-evaluated';
  return facts.targets.every(t => t.hasIndicator) ? 'pass' : 'fail';
}
