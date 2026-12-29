// Turn a no-keyboard-trap sensor report into conformance claim drafts — the third
// `runtime`-method producer, the twin of focus-visible-derive.ts (2.4.7). The
// driver (headless Chrome in CI) is UNTRUSTED: its report carries raw FACTS only,
// never a verdict. This module is the backend trust gate — it re-validates the
// fact shape (A9) and RE-JUDGES pass/fail server-side with the same pure
// `judgeKeyboardTrap` the driver used, so a compromised CI job cannot mint a
// signed `pass`.
//
// Claims are emitted at (page, 2.1.2) granularity on `page:` subjects — 2.1.2 is a
// per-page property (keyboard focus can always escape), not a transition. Import
// from the pure `./sensor` subpath, NOT the barrel.
import {
  judgeKeyboardTrap,
  canonicalizeKeyboardTrapFacts,
  type KeyboardTrapFacts,
} from '@a11y-fixer/core/sensor';
import { pageSubjectKey } from './claim.js';
import type { ClaimDraft } from './ledger.js';
import { levelOf } from './wcag-matrix.js';
import { runtimePassEligibleCriteria } from './evaluated-set.js';

/** The criterion this sensor observes. Kept explicit so widening is a visible edit. */
const NO_KEYBOARD_TRAP_CRITERION = '2.1.2';

/** One observed page in the report: a route name, its criterion, and raw facts. */
export interface NoKeyboardTrapPageObservation {
  routeName: string;
  criterion: string;
  facts: KeyboardTrapFacts;
}

export interface NoKeyboardTrapReport {
  schema: string;
  engine: string | null;
  engineVersion: string | null;
  pages: NoKeyboardTrapPageObservation[];
}

/** The no-keyboard-trap contract schema the Action posts. */
export const NO_KEYBOARD_TRAP_REPORT_SCHEMA = 'a11y-fixer.no-keyboard-trap/1';

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Strictly validate the confinement sub-object (or its null), A9. */
function isConfinement(v: unknown): boolean {
  if (v === null) return true;
  return (
    isObject(v) &&
    Array.isArray(v.cycleSigHashes) &&
    v.cycleSigHashes.every(h => typeof h === 'string') &&
    typeof v.escapedByShiftTab === 'boolean' &&
    typeof v.escapedByEscape === 'boolean'
  );
}

/** Strictly validate keyboard-trap facts (A9). Returns the typed facts, or null. */
function parseFacts(v: unknown): KeyboardTrapFacts | null {
  if (!isObject(v)) return null;
  if (typeof v.routeLabel !== 'string') return null;
  if (typeof v.settled !== 'boolean') return null;
  if (typeof v.focusableCount !== 'number') return null;
  if (!('confinement' in v) || !isConfinement(v.confinement)) return null;
  return v as unknown as KeyboardTrapFacts;
}

/**
 * Parse + validate the no-keyboard-trap report embedded in the check-run output.
 * Returns null (never throws) for absent/non-JSON/wrong-schema text; pages that
 * fail fact validation are dropped individually so one forged page can't poison
 * the rest.
 */
export function parseNoKeyboardTrapReport(
  text: string | null | undefined,
): NoKeyboardTrapReport | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.schema !== NO_KEYBOARD_TRAP_REPORT_SCHEMA) return null;
  const pagesRaw = Array.isArray(raw.pages) ? raw.pages : [];
  const pages: NoKeyboardTrapPageObservation[] = [];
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
 * Derive runtime claim drafts from a validated no-keyboard-trap report. `repoId` is
 * the TRUSTED repo id from the webhook (never the report), and `assertedAt` is the
 * check-run completion time so a redelivered report produces byte-identical claims.
 */
export function noKeyboardTrapDerive(
  report: NoKeyboardTrapReport,
  repoId: number,
  assertedAt: string,
): ClaimDraft[] {
  const assertedBy =
    report.engine && report.engineVersion
      ? `no-keyboard-trap-sensor@${report.engine}/${report.engineVersion}`
      : 'no-keyboard-trap-sensor';
  const passEligible = runtimePassEligibleCriteria();
  const drafts: ClaimDraft[] = [];
  // One claim per observed page; a redelivered report must not duplicate a subject.
  const seen = new Set<string>();

  for (const pageObs of report.pages) {
    const criterion = pageObs.criterion;
    if (criterion !== NO_KEYBOARD_TRAP_CRITERION) continue; // pinned criterion only
    const level = levelOf(criterion);
    if (!level) continue;

    // Re-judge server-side from the raw facts — the authoritative decision (A9).
    let state = judgeKeyboardTrap(pageObs.facts);
    if (state === 'pass' && !passEligible.has(criterion)) state = 'not-evaluated';

    const subjectKey = pageSubjectKey(repoId, pageObs.facts.routeLabel);
    if (seen.has(subjectKey)) continue; // duplicate page in one report: first-wins
    seen.add(subjectKey);

    const canonical = canonicalizeKeyboardTrapFacts(pageObs.facts);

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
