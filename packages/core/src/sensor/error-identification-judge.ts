// The 3.3.1 judge — the single pure function that turns raw error-identification
// facts into a verdict. Like the other sensor judges, it is the ONLY place
// pass/fail is decided and it runs twice: in the driver (CI check conclusion)
// and in the backend (to mint the signed claim), so the fast signal and the
// authoritative claim can never disagree.
import type { ErrorIdentificationFacts } from './error-identification-facts.js';

/** The verdict the judge may return. Never a guessed pass: ambiguity is not-evaluated. */
export type ErrorIdentificationObservation = 'pass' | 'fail' | 'not-evaluated';

/**
 * Judge one page's error-identification pass against WCAG 3.3.1 (Error
 * Identification):
 *  - `not-evaluated` when the page never settled, or NO form detected an error —
 *    3.3.1 only applies once an error is automatically detected, so with nothing
 *    detected we assert nothing (never a guessed pass OR a false fail, A4);
 *  - `fail` when ANY form that detected an error did NOT describe it in
 *    programmatically-associated text — the litigated failure the sensor exists
 *    to catch;
 *  - `pass` when every form that detected an error identified it in text.
 *
 * Note: a `pass` here means "every error the sensor could provoke was identified",
 * NOT that the whole product conforms — the backend derive never promotes this to
 * a warranted pass (3.3.1 is not runtime-pass-eligible).
 */
export function judgeErrorIdentification(
  facts: ErrorIdentificationFacts,
): ErrorIdentificationObservation {
  if (!facts.settled) return 'not-evaluated';
  const detecting = facts.forms.filter(f => f.errorDetected);
  if (detecting.length === 0) return 'not-evaluated';
  return detecting.every(f => f.identifiedInText) ? 'pass' : 'fail';
}
