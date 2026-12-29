// The 2.1.2 judge — the single pure function that turns raw keyboard-trap facts
// into a verdict. Like the other sensor judges, it is the ONLY place pass/fail is
// decided and it runs twice: in the driver (CI check conclusion) and in the
// backend (to mint the signed claim), so the fast signal and the authoritative
// claim can never disagree.
import type { KeyboardTrapFacts } from './no-keyboard-trap-facts.js';

/** The verdict the judge may return. Never a guessed pass: ambiguity is not-evaluated. */
export type KeyboardTrapObservation = 'pass' | 'fail' | 'not-evaluated';

/**
 * Judge one page's keyboard-trap pass against WCAG 2.1.2 (No Keyboard Trap):
 *  - `not-evaluated` when the pass never settled, or there were NO focusable
 *    elements to observe — we assert nothing (never a guessed pass OR a false
 *    fail, A4);
 *  - `pass` when forward tabbing traversed the full focusable set with no
 *    confinement, OR confinement was observed but Shift+Tab or Escape broke out of
 *    it (a well-behaved modal that releases on Escape passes);
 *  - `fail` when focus was confined to a proper subset AND neither Shift+Tab nor
 *    Escape could move focus out — the litigated trap the sensor exists to catch.
 */
export function judgeKeyboardTrap(facts: KeyboardTrapFacts): KeyboardTrapObservation {
  if (!facts.settled) return 'not-evaluated';
  if (facts.focusableCount === 0) return 'not-evaluated';
  const c = facts.confinement;
  if (c === null) return 'pass';
  if (c.escapedByShiftTab || c.escapedByEscape) return 'pass';
  return 'fail';
}
