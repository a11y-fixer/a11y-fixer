// The pure, browser-free logic the error-identification observer runs over raw
// per-form captures — kept separate from the Puppeteer glue (excluded from
// coverage) so the parts that decide what a 3.3.1 fact says are unit-tested
// without a browser. The observer probes each form with an invalid submit and
// captures booleans + field signatures; this module turns them into facts.
import { redactRouteLabel } from './facts.js';
import {
  hashText,
  type ErrorFormObservation,
  type ErrorIdentificationFacts,
} from './error-identification-facts.js';

/**
 * One form's raw capture after the bounded invalid-submit probe, before hashing.
 * `sig` is the form's structural signature; `erroringFieldSigs` the signatures of
 * fields flagged invalid. `escaped` is true when the submit navigated the page or
 * fired a network request — an escaped form can't be trusted (state may have
 * mutated) and is dropped.
 */
export interface RawErrorForm {
  sig: string;
  escaped: boolean;
  errorDetected: boolean;
  identifiedInText: boolean;
  erroringFieldSigs: string[];
}

/**
 * Build one form's observation, or null when the form escaped the probe (and so
 * can't be honestly judged). A non-escaped form is recorded only when it actually
 * detected an error — a form that accepted the empty submit surfaced no error and
 * is nothing for 3.3.1 to say.
 */
export function buildErrorFormObservation(raw: RawErrorForm): ErrorFormObservation | null {
  if (raw.escaped) return null;
  if (!raw.errorDetected) return null;
  return {
    formSigHash: hashText(raw.sig),
    errorDetected: true,
    identifiedInText: raw.identifiedInText,
    erroringFieldSigHashes: raw.erroringFieldSigs.map(hashText),
  };
}

/**
 * Assemble the raw error-identification facts for one page from its probed forms.
 * `formsFound` is the count of forms present before the probe; the page is settled
 * only when a form existed AND at least one probe ran without escaping (so we have
 * a real observation to judge). A page with no forms, or where every form escaped,
 * is not-evaluated (A4).
 */
export function buildErrorIdentificationFacts(opts: {
  routePath: string;
  formsFound: number;
  anyProbed: boolean;
  forms: RawErrorForm[];
}): ErrorIdentificationFacts {
  const forms: ErrorFormObservation[] = [];
  for (const raw of opts.forms) {
    const f = buildErrorFormObservation(raw);
    if (f) forms.push(f);
  }
  return {
    routeLabel: redactRouteLabel(opts.routePath),
    settled: opts.formsFound > 0 && opts.anyProbed,
    forms,
  };
}
