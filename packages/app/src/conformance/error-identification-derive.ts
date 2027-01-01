// Turn an error-identification sensor report into conformance claim drafts — a
// `runtime`-method producer, the twin of non-text-contrast-derive.ts (1.4.11).
// The driver (headless Chrome in CI) is UNTRUSTED: its report carries raw FACTS
// only, never a verdict. This module is the backend trust gate — it re-validates
// the fact shape (A9) and RE-JUDGES pass/fail server-side with the same pure
// `judgeErrorIdentification` the driver used, so a compromised CI job cannot mint
// a signed pass.
//
// Claims are emitted at (page, 3.3.1) granularity on `page:` subjects. 3.3.1 is
// NOT runtime-pass-eligible (`evaluated-set.ts`): a clean probe can't prove every
// error path identifies itself, so a page-level `pass` can't be honestly
// warranted and demotes to `not-evaluated`. A detected-but-unidentified error
// still signs a `fail`. Import from the pure `./sensor` subpath, NOT the barrel.
import {
  judgeErrorIdentification,
  canonicalizeErrorIdentificationFacts,
  type ErrorIdentificationFacts,
} from '@a11y-fixer/core/sensor';
import { pageSubjectKey } from './claim.js';
import type { ClaimDraft } from './ledger.js';
import { levelOf } from './wcag-matrix.js';
import { runtimePassEligibleCriteria } from './evaluated-set.js';

/** The criterion this sensor observes. Kept explicit so widening is a visible edit. */
const ERROR_IDENTIFICATION_CRITERION = '3.3.1';

/** One observed page in the report: a route name, its criterion, and raw facts. */
export interface ErrorIdentificationPageObservation {
  routeName: string;
  criterion: string;
  facts: ErrorIdentificationFacts;
}

export interface ErrorIdentificationReport {
  schema: string;
  engine: string | null;
  engineVersion: string | null;
  pages: ErrorIdentificationPageObservation[];
}

/** The error-identification contract schema the Action posts. */
export const ERROR_IDENTIFICATION_REPORT_SCHEMA = 'a11y-fixer.error-identification/1';

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Strictly validate one observed form — a forged/garbage entry drops the page. */
function isForm(v: unknown): boolean {
  return (
    isObject(v) &&
    typeof v.formSigHash === 'string' &&
    typeof v.errorDetected === 'boolean' &&
    typeof v.identifiedInText === 'boolean' &&
    Array.isArray(v.erroringFieldSigHashes) &&
    v.erroringFieldSigHashes.every(h => typeof h === 'string')
  );
}

/** Strictly validate error-identification facts (A9). Returns the typed facts, or null. */
function parseFacts(v: unknown): ErrorIdentificationFacts | null {
  if (!isObject(v)) return null;
  if (typeof v.routeLabel !== 'string') return null;
  if (typeof v.settled !== 'boolean') return null;
  if (!Array.isArray(v.forms) || !v.forms.every(isForm)) return null;
  return v as unknown as ErrorIdentificationFacts;
}

/**
 * Parse + validate the error-identification report embedded in the check-run
 * output. Returns null (never throws) for absent/non-JSON/wrong-schema text;
 * pages that fail fact validation are dropped individually so one forged page
 * can't poison the rest.
 */
export function parseErrorIdentificationReport(
  text: string | null | undefined,
): ErrorIdentificationReport | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.schema !== ERROR_IDENTIFICATION_REPORT_SCHEMA) return null;
  const pagesRaw = Array.isArray(raw.pages) ? raw.pages : [];
  const pages: ErrorIdentificationPageObservation[] = [];
  for (const p of pagesRaw) {
    if (!isObject(p) || typeof p.routeName !== 'string' || typeof p.criterion !== 'string') continue;
    const facts = parseFacts(p.facts);
    if (!facts) continue; // malformed/forged observation: reject this page (A9)
    pages.push({ routeName: p.routeName, criterion: p.criterion, facts });
  }
  return {
    schema: raw.schema,
    engine: typeof raw.engine === 'string' ? raw.engine : null,
    engineVersion: typeof raw.engineVersion === 'string' ? raw.engineVersion : null,
    pages,
  };
}

/**
 * Derive runtime claim drafts from a validated error-identification report.
 * `repoId` is the TRUSTED repo id from the webhook (never the report), and
 * `assertedAt` is the check-run completion time so a redelivered report produces
 * byte-identical claims.
 */
export function errorIdentificationDerive(
  report: ErrorIdentificationReport,
  repoId: number,
  assertedAt: string,
): ClaimDraft[] {
  const assertedBy =
    report.engine && report.engineVersion
      ? `error-identification-sensor@${report.engine}/${report.engineVersion}`
      : 'error-identification-sensor';
  const passEligible = runtimePassEligibleCriteria();
  const drafts: ClaimDraft[] = [];
  // One claim per observed page; a redelivered report must not duplicate a subject.
  const seen = new Set<string>();

  for (const pageObs of report.pages) {
    const criterion = pageObs.criterion;
    if (criterion !== ERROR_IDENTIFICATION_CRITERION) continue; // pinned criterion only
    const level = levelOf(criterion);
    if (!level) continue;

    // Re-judge server-side from the raw facts — the authoritative decision (A9).
    let state = judgeErrorIdentification(pageObs.facts);
    // 3.3.1 is not pass-eligible: a clean probe can't warrant a full pass, so it
    // is honestly `not-evaluated`. A detected-but-unidentified error still fails.
    if (state === 'pass' && !passEligible.has(criterion)) state = 'not-evaluated';

    const subjectKey = pageSubjectKey(repoId, pageObs.facts.routeLabel);
    if (seen.has(subjectKey)) continue; // duplicate page in one report: first-wins
    seen.add(subjectKey);

    const canonical = canonicalizeErrorIdentificationFacts(pageObs.facts);

    drafts.push({
      body: {
        subjectKind: 'page',
        subjectKey,
        criterion,
        wcagVersion: '2.2',
        level,
        state,
        method: 'runtime',
        confidence: 1, // directly observed; the judge never returns a partial belief
        assertedBy,
        assertedAt,
      },
      evidence:
        state === 'not-evaluated'
          ? null
          : { type: 'dom-trace', producerVersion: assertedBy, blob: canonical },
    });
  }

  return drafts;
}
