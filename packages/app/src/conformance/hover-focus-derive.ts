// Turn a hover/focus sensor report into conformance claim drafts — a
// `runtime`-method producer, the twin of focus-visible-derive.ts (2.4.7). The
// driver (headless Chrome in CI) is UNTRUSTED: its report carries raw FACTS only,
// never a verdict. This module is the backend trust gate — it re-validates the
// fact shape (A9) and RE-JUDGES pass/fail server-side with the same pure
// `judgeHoverFocus` the driver used, so a compromised CI job cannot mint a signed
// pass.
//
// Claims are emitted at (page, 1.4.13) granularity on `page:` subjects — 1.4.13 is
// a per-page property (every tooltip/popover revealed on the page is dismissable,
// hoverable, and persistent), not a transition. 1.4.13 IS runtime-pass-eligible
// (`evaluated-set.ts`): the three properties are directly observed on the triggers
// reached, so a clean page mints a warranted `pass`. Import from the pure
// `./sensor` subpath, NOT the barrel.
import {
  judgeHoverFocus,
  canonicalizeHoverFocusFacts,
  type HoverFocusFacts,
} from '@a11y-fixer/core/sensor';
import { pageSubjectKey } from './claim.js';
import type { ClaimDraft } from './ledger.js';
import { levelOf } from './wcag-matrix.js';
import { runtimePassEligibleCriteria } from './evaluated-set.js';

/** The criterion this sensor observes. Kept explicit so widening is a visible edit. */
const HOVER_FOCUS_CRITERION = '1.4.13';

/** One observed page in the report: a route name, its criterion, and raw facts. */
export interface HoverFocusPageObservation {
  routeName: string;
  criterion: string;
  facts: HoverFocusFacts;
}

export interface HoverFocusReport {
  schema: string;
  engine: string | null;
  engineVersion: string | null;
  pages: HoverFocusPageObservation[];
}

/** The hover/focus contract schema the Action posts. */
export const HOVER_FOCUS_REPORT_SCHEMA = 'a11y-fixer.hover-focus/1';

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Strictly validate one hover target — a forged/garbage entry drops the page. */
function isHoverTarget(v: unknown): boolean {
  return (
    isObject(v) &&
    typeof v.sigHash === 'string' &&
    (v.via === 'hover' || v.via === 'focus') &&
    typeof v.dismissable === 'boolean' &&
    typeof v.hoverable === 'boolean' &&
    typeof v.persistent === 'boolean'
  );
}

/** Strictly validate hover/focus facts (A9). Returns the typed facts, or null. */
function parseFacts(v: unknown): HoverFocusFacts | null {
  if (!isObject(v)) return null;
  if (typeof v.routeLabel !== 'string') return null;
  if (typeof v.settled !== 'boolean') return null;
  if (!Array.isArray(v.targets) || !v.targets.every(isHoverTarget)) return null;
  return v as unknown as HoverFocusFacts;
}

/**
 * Parse + validate the hover/focus report embedded in the check-run output.
 * Returns null (never throws) for absent/non-JSON/wrong-schema text; pages that
 * fail fact validation are dropped individually so one forged page can't poison
 * the rest.
 */
export function parseHoverFocusReport(text: string | null | undefined): HoverFocusReport | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.schema !== HOVER_FOCUS_REPORT_SCHEMA) return null;
  const pagesRaw = Array.isArray(raw.pages) ? raw.pages : [];
  const pages: HoverFocusPageObservation[] = [];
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
 * Derive runtime claim drafts from a validated hover/focus report. `repoId` is the
 * TRUSTED repo id from the webhook (never the report), and `assertedAt` is the
 * check-run completion time so a redelivered report produces byte-identical claims.
 */
export function hoverFocusDerive(
  report: HoverFocusReport,
  repoId: number,
  assertedAt: string,
): ClaimDraft[] {
  const assertedBy =
    report.engine && report.engineVersion
      ? `hover-focus-sensor@${report.engine}/${report.engineVersion}`
      : 'hover-focus-sensor';
  const passEligible = runtimePassEligibleCriteria();
  const drafts: ClaimDraft[] = [];
  // One claim per observed page; a redelivered report must not duplicate a subject.
  const seen = new Set<string>();

  for (const pageObs of report.pages) {
    const criterion = pageObs.criterion;
    if (criterion !== HOVER_FOCUS_CRITERION) continue; // pinned criterion only
    const level = levelOf(criterion);
    if (!level) continue;

    // Re-judge server-side from the raw facts — the authoritative decision (A9).
    let state = judgeHoverFocus(pageObs.facts);
    if (state === 'pass' && !passEligible.has(criterion)) state = 'not-evaluated';

    const subjectKey = pageSubjectKey(repoId, pageObs.facts.routeLabel);
    if (seen.has(subjectKey)) continue; // duplicate page in one report: first-wins
    seen.add(subjectKey);

    const canonical = canonicalizeHoverFocusFacts(pageObs.facts);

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
