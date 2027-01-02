// The 1.4.13 judge — the single pure function that turns raw hover/focus facts
// into a verdict. Like the other sensor judges, it is the ONLY place pass/fail is
// decided and it runs twice: in the driver (CI check conclusion) and in the
// backend (to mint the signed claim), so the fast signal and the authoritative
// claim can never disagree.
import type { HoverFocusFacts } from './hover-focus-facts.js';

/** The verdict the judge may return. Never a guessed pass: ambiguity is not-evaluated. */
export type HoverFocusObservation = 'pass' | 'fail' | 'not-evaluated';

/**
 * Judge one page's hover/focus pass against WCAG 1.4.13 (Content on Hover or
 * Focus):
 *  - `not-evaluated` when the pass never settled, or NO trigger revealed
 *    hover/focus content — 1.4.13 only applies once additional content is
 *    revealed, so with nothing revealed we assert nothing (never a guessed pass
 *    OR a false fail, A4);
 *  - `fail` when ANY revealed-content trigger was not dismissable, not hoverable,
 *    or not persistent — the litigated failure the sensor exists to catch;
 *  - `pass` when every revealed-content trigger satisfied all three properties.
 *
 * Note: a `pass` here means "every tooltip the sensor could provoke satisfied
 * 1.4.13", NOT that the whole product conforms — the backend derive only promotes
 * this to a warranted pass because 1.4.13's properties are directly observable on
 * the triggers that were reached.
 */
export function judgeHoverFocus(facts: HoverFocusFacts): HoverFocusObservation {
  if (!facts.settled) return 'not-evaluated';
  if (facts.targets.length === 0) return 'not-evaluated';
  return facts.targets.every(t => t.dismissable && t.hoverable && t.persistent) ? 'pass' : 'fail';
}
