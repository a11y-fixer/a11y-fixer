// Turn a focus-order sensor report into conformance claim drafts — the third
// `runtime`-method producer, the twin of focus-visible-derive.ts (2.4.7). The
// driver (headless Chrome in CI) is UNTRUSTED: its report carries raw FACTS only,
// never a verdict. This module is the backend trust gate — it re-validates the
// fact shape (A9) and RE-JUDGES pass/fail server-side with the same pure
// `judgeFocusOrder` the driver used, so a compromised CI job cannot mint a
// signed `pass`.
//
// Claims are emitted at (page, 2.4.3) granularity on `page:` subjects — 2.4.3 is
// a per-page property (keyboard focus moves through the page in a meaningful
// order), not a transition. Import from the pure `./sensor` subpath, NOT the barrel.
import {
  judgeFocusOrder,
  canonicalizeFocusOrderFacts,
  type FocusOrderFacts,
} from '@a11y-fixer/core/sensor';
import { pageSubjectKey } from './claim.js';
import type { ClaimDraft } from './ledger.js';
import { levelOf } from './wcag-matrix.js';
import { runtimePassEligibleCriteria } from './evaluated-set.js';

/** The criterion this sensor observes. Kept explicit so widening is a visible edit. */
const FOCUS_ORDER_CRITERION = '2.4.3';

/** One observed page in the report: a route name, its criterion, and raw facts. */
export interface FocusOrderPageObservation {
  routeName: string;
  criterion: string;
  facts: FocusOrderFacts;
}

export interface FocusOrderReport {
  schema: string;
  engine: string | null;
  engineVersion: string | null;
  pages: FocusOrderPageObservation[];
}

/** The focus-order contract schema the Action posts. */
export const FOCUS_ORDER_REPORT_SCHEMA = 'a11y-fixer.focus-order/1';

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Strictly validate one focus-order target — a forged/garbage entry drops the page. */
function isFocusOrderTarget(v: unknown): boolean {
  return (
    isObject(v) &&
    typeof v.sigHash === 'string' &&
    Number.isFinite(v.x) &&
    Number.isFinite(v.y) &&
    Number.isFinite(v.width) &&
    Number.isFinite(v.height)
  );
}

/** Strictly validate focus-order facts (A9). Returns the typed facts, or null. */
function parseFacts(v: unknown): FocusOrderFacts | null {
  if (!isObject(v)) return null;
  if (typeof v.routeLabel !== 'string') return null;
  if (typeof v.settled !== 'boolean') return null;
  if (!Array.isArray(v.targets) || !v.targets.every(isFocusOrderTarget)) return null;
  return v as unknown as FocusOrderFacts;
}

/**
 * Parse + validate the focus-order report embedded in the check-run output.
 * Returns null (never throws) for absent/non-JSON/wrong-schema text; pages that
 * fail fact validation are dropped individually so one forged page can't poison
 * the rest.
 */
export function parseFocusOrderReport(text: string | null | undefined): FocusOrderReport | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.schema !== FOCUS_ORDER_REPORT_SCHEMA) return null;
  const pagesRaw = Array.isArray(raw.pages) ? raw.pages : [];
  const pages: FocusOrderPageObservation[] = [];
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
 * Derive runtime claim drafts from a validated focus-order report. `repoId` is
 * the TRUSTED repo id from the webhook (never the report), and `assertedAt` is the
 * check-run completion time so a redelivered report produces byte-identical claims.
 */
export function focusOrderDerive(
  report: FocusOrderReport,
  repoId: number,
  assertedAt: string,
): ClaimDraft[] {
  const assertedBy =
    report.engine && report.engineVersion
      ? `focus-order-sensor@${report.engine}/${report.engineVersion}`
      : 'focus-order-sensor';
  const passEligible = runtimePassEligibleCriteria();
  const drafts: ClaimDraft[] = [];
  // One claim per observed page; a redelivered report must not duplicate a subject.
  const seen = new Set<string>();

  for (const pageObs of report.pages) {
    const criterion = pageObs.criterion;
    if (criterion !== FOCUS_ORDER_CRITERION) continue; // pinned criterion only
    const level = levelOf(criterion);
    if (!level) continue;

    // Re-judge server-side from the raw facts — the authoritative decision (A9).
    let state = judgeFocusOrder(pageObs.facts);
    if (state === 'pass' && !passEligible.has(criterion)) state = 'not-evaluated';

    const subjectKey = pageSubjectKey(repoId, pageObs.facts.routeLabel);
    if (seen.has(subjectKey)) continue; // duplicate page in one report: first-wins
    seen.add(subjectKey);

    const canonical = canonicalizeFocusOrderFacts(pageObs.facts);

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
