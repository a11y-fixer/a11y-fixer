// Runtime sensor — the raw observation ("facts") for WCAG 3.3.1 (Error
// Identification): when a form automatically DETECTS an input error, is the item
// in error identified and the error described to the user in TEXT? Like the other
// sensors, the driver (headless Chrome) is UNTRUSTED and ships FACTS ONLY —
// hashes + booleans, never a verdict; one pure `judgeErrorIdentification` turns
// facts into a verdict, and the backend re-runs it to mint the signed claim.
//
// Two hard rules, identical to the other sensors:
//  - PII/robustness (A8): form + field identity travels as a sha-256 hash only,
//    never the verbatim markup/text/user input. We record only whether error text
//    exists and is associated, never the text itself.
//  - Determinism (A5): two runs over the same page must hash identically, so the
//    form list (and each form's erroring-field hash list) is sorted before it
//    enters the evidence blob.
import { hashText } from './facts.js';

export { hashText };

/** The WCAG criterion this sensor observes (Level A). */
export const ERROR_IDENTIFICATION_CRITERION = '3.3.1';

/**
 * One form that DETECTED an input error after a bounded invalid-submit probe.
 * Only forms that surfaced an error become observations — a form that accepted
 * the (empty) submit, or that escaped the probe (navigation / network), is not
 * recorded, so the sensor never fabricates an error to judge.
 */
export interface ErrorFormObservation {
  /** Hashed structural signature of the form — PII-safe stable identity. */
  formSigHash: string;
  /**
   * True when invalid submit produced a detectable error signal: a native
   * constraint violation (`:invalid` + non-empty `validationMessage`) OR an error
   * element that appeared / gained text (`[role=alert]`, `aria-live`,
   * `aria-invalid="true"`, or an error/invalid-class node).
   */
  errorDetected: boolean;
  /**
   * True when the detected error is described in non-empty TEXT that is
   * programmatically associated with an erroring field: the field is
   * `aria-invalid="true"` AND an `aria-describedby`/`aria-errormessage` target
   * holds non-empty text, OR the native `validationMessage` is non-empty
   * (UA-provided text identification). False ⇒ the litigated 3.3.1 failure.
   */
  identifiedInText: boolean;
  /** Hashed signatures of the fields flagged invalid — PII-safe evidence, sorted (A5). */
  erroringFieldSigHashes: string[];
}

/**
 * The raw observation of one page's error-identification pass. NO verdict field:
 * pass/fail is derived by `judgeErrorIdentification`, in the driver (CI
 * conclusion) and again in the backend (signed claim).
 */
export interface ErrorIdentificationFacts {
  /** Redacted route label this page was observed at — evidence only. */
  routeLabel: string;
  /**
   * True when at least one form was found AND a bounded submit probe ran without
   * escaping (no navigation / no network request); false ⇒ not-evaluated (A4).
   */
  settled: boolean;
  /** One entry per form that DETECTED an error during the probe. */
  forms: ErrorFormObservation[];
}

/** Stable sort key for a form — so observation order can't perturb the hash. */
function formKey(f: ErrorFormObservation): string {
  return `${f.formSigHash}\u0000${f.errorDetected}\u0000${f.identifiedInText}`;
}

/**
 * Canonicalize facts for hashing: sort each form's erroring-field hash list, then
 * the form list, so two runs over a structurally identical page produce
 * byte-identical evidence (A5).
 */
export function canonicalizeErrorIdentificationFacts(
  facts: ErrorIdentificationFacts,
): ErrorIdentificationFacts {
  const forms = facts.forms
    .map(f => ({
      ...f,
      erroringFieldSigHashes: [...f.erroringFieldSigHashes].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => formKey(a).localeCompare(formKey(b)));
  return { ...facts, forms };
}
