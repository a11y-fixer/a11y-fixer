// The 1.4.11 judge — the single pure function that turns raw non-text-contrast
// facts into a verdict. Like the other sensor judges, it is the ONLY place
// pass/fail is decided and it runs twice: in the driver (CI check conclusion)
// and in the backend (to mint the signed claim), so the fast signal and the
// authoritative claim can never disagree.
import type { NonTextContrastFacts } from './non-text-contrast-facts.js';

/** The verdict the judge may return. Never a guessed pass: ambiguity is not-evaluated. */
export type NonTextContrastObservation = 'pass' | 'fail' | 'not-evaluated';

/**
 * Judge one page's non-text-contrast pass against WCAG 1.4.11 (Non-text
 * Contrast):
 *  - `not-evaluated` when the page never settled, or there were NO measurable
 *    non-text elements — we assert nothing (never a guessed pass OR a false
 *    fail, A4);
 *  - `fail` when ANY measured element fell below the 3:1 threshold — the
 *    litigated failure the sensor exists to catch;
 *  - `pass` when every measured element cleared 3:1.
 *
 * Note: a `pass` here means "every element the sensor could enumerate conformed",
 * NOT that the page is fully conformant — graphical objects can't be exhaustively
 * enumerated, so the backend derive never promotes this to a warranted pass.
 */
export function judgeNonTextContrast(
  facts: NonTextContrastFacts,
): NonTextContrastObservation {
  if (!facts.settled) return 'not-evaluated';
  if (facts.targets.length === 0) return 'not-evaluated';
  return facts.targets.every(t => t.meets) ? 'pass' : 'fail';
}
