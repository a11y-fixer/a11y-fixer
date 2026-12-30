// Turn a non-text-contrast sensor report into conformance claim drafts — a
// `runtime`-method producer, the twin of focus-visible-derive.ts (2.4.7). The
// driver (headless Chrome in CI) is UNTRUSTED: its report carries raw FACTS only,
// never a verdict. This module is the backend trust gate — it re-validates the
// fact shape (A9) and RE-JUDGES pass/fail server-side with the same pure
// `judgeNonTextContrast` the driver used, so a compromised CI job cannot mint a
// signed pass.
//
// Claims are emitted at (page, 1.4.11) granularity on `page:` subjects. 1.4.11 is
// NOT runtime-pass-eligible (`evaluated-set.ts`): graphical objects can't be
// exhaustively enumerated, so a page-level `pass` can't be honestly warranted and
// demotes to `not-evaluated`. Observed sub-3:1 elements still sign a `fail`.
// Import from the pure `./sensor` subpath, NOT the barrel.
import {
  judgeNonTextContrast,
  canonicalizeNonTextContrastFacts,
  type NonTextContrastFacts,
} from '@a11y-fixer/core/sensor';
import { pageSubjectKey } from './claim.js';
import type { ClaimDraft } from './ledger.js';
import { levelOf } from './wcag-matrix.js';
import { runtimePassEligibleCriteria } from './evaluated-set.js';

/** The criterion this sensor observes. Kept explicit so widening is a visible edit. */
const NON_TEXT_CONTRAST_CRITERION = '1.4.11';

/** One observed page in the report: a route name, its criterion, and raw facts. */
export interface NonTextContrastPageObservation {
  routeName: string;
  criterion: string;
  facts: NonTextContrastFacts;
}

export interface NonTextContrastReport {
  schema: string;
  engine: string | null;
  engineVersion: string | null;
  pages: NonTextContrastPageObservation[];
}

/** The non-text-contrast contract schema the Action posts. */
export const NON_TEXT_CONTRAST_REPORT_SCHEMA = 'a11y-fixer.non-text-contrast/1';

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Strictly validate one measured target — a forged/garbage entry drops the page. */
function isTarget(v: unknown): boolean {
  return (
    isObject(v) &&
    typeof v.sigHash === 'string' &&
    (v.kind === 'control' || v.kind === 'focus-indicator' || v.kind === 'graphical') &&
    typeof v.ratio === 'number' &&
    Number.isFinite(v.ratio) &&
    typeof v.meets === 'boolean'
  );
}

/** Strictly validate non-text-contrast facts (A9). Returns the typed facts, or null. */
function parseFacts(v: unknown): NonTextContrastFacts | null {
  if (!isObject(v)) return null;
  if (typeof v.routeLabel !== 'string') return null;
  if (typeof v.settled !== 'boolean') return null;
  if (!Array.isArray(v.targets) || !v.targets.every(isTarget)) return null;
  return v as unknown as NonTextContrastFacts;
}

/**
 * Parse + validate the non-text-contrast report embedded in the check-run output.
 * Returns null (never throws) for absent/non-JSON/wrong-schema text; pages that
 * fail fact validation are dropped individually so one forged page can't poison
 * the rest.
 */
export function parseNonTextContrastReport(
  text: string | null | undefined,
): NonTextContrastReport | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.schema !== NON_TEXT_CONTRAST_REPORT_SCHEMA) return null;
  const pagesRaw = Array.isArray(raw.pages) ? raw.pages : [];
  const pages: NonTextContrastPageObservation[] = [];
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
 * Derive runtime claim drafts from a validated non-text-contrast report. `repoId`
 * is the TRUSTED repo id from the webhook (never the report), and `assertedAt` is
 * the check-run completion time so a redelivered report produces byte-identical
 * claims.
 */
export function nonTextContrastDerive(
  report: NonTextContrastReport,
  repoId: number,
  assertedAt: string,
): ClaimDraft[] {
  const assertedBy =
    report.engine && report.engineVersion
      ? `non-text-contrast-sensor@${report.engine}/${report.engineVersion}`
      : 'non-text-contrast-sensor';
  const passEligible = runtimePassEligibleCriteria();
  const drafts: ClaimDraft[] = [];
  // One claim per observed page; a redelivered report must not duplicate a subject.
  const seen = new Set<string>();

  for (const pageObs of report.pages) {
    const criterion = pageObs.criterion;
    if (criterion !== NON_TEXT_CONTRAST_CRITERION) continue; // pinned criterion only
    const level = levelOf(criterion);
    if (!level) continue;

    // Re-judge server-side from the raw facts — the authoritative decision (A9).
    let state = judgeNonTextContrast(pageObs.facts);
    // 1.4.11 is not pass-eligible (un-enumerable graphical objects): a clean page
    // is honestly `not-evaluated`, not a warranted pass.
    if (state === 'pass' && !passEligible.has(criterion)) state = 'not-evaluated';

    const subjectKey = pageSubjectKey(repoId, pageObs.facts.routeLabel);
    if (seen.has(subjectKey)) continue; // duplicate page in one report: first-wins
    seen.add(subjectKey);

    const canonical = canonicalizeNonTextContrastFacts(pageObs.facts);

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
