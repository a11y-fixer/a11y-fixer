// `check_run` webhook handler — the dashboard's primary data source.
//
// The composite Action posts a Check Run named `a11y-fixer` from customer CI
// (github-action `report.ts` → postCheckRun). Subscribing to `check_run` lets
// the control plane record every scan with no phone home: we persist what GitHub
// sends us about that Check Run, plus the structured scan contract the Action
// embeds in `output.text`.
//
// We act on `completed` runs named `a11y-fixer` only; every other action or
// Check Run name is ignored. When the embedded contract is present it gives the
// exact violation count and per-violation detail (persisted to `violations`);
// otherwise we fall back to the Check Run's annotation count and record no
// detail rows (e.g. an older Action version).
import type { ScanRecord, Store, ViolationRecord } from '../../db/store.js';
import type { CheckRunEvent } from '../events.js';
import { deriveClaims, type DerivableScan } from '../../conformance/ledger-derive.js';
import { writeClaims } from '../../conformance/ledger.js';
import type { ScanPath } from '../../conformance/evaluated-set.js';
import { randomUUID } from 'node:crypto';
import { parseSensorReport, sensorDerive } from '../../conformance/sensor-derive.js';
import {
  parseFocusVisibleReport,
  focusVisibleDerive,
} from '../../conformance/focus-visible-derive.js';
import {
  parseNoKeyboardTrapReport,
  noKeyboardTrapDerive,
} from '../../conformance/no-keyboard-trap-derive.js';
import {
  parseFocusOrderReport,
  focusOrderDerive,
} from '../../conformance/focus-order-derive.js';
import {
  parseNonTextContrastReport,
  nonTextContrastDerive,
} from '../../conformance/non-text-contrast-derive.js';
import {
  parseErrorIdentificationReport,
  errorIdentificationDerive,
} from '../../conformance/error-identification-derive.js';
import {
  parseHoverFocusReport,
  hoverFocusDerive,
} from '../../conformance/hover-focus-derive.js';
import {
  parseSemanticReport,
  deriveSemantic,
  semanticTelemetry,
} from '../../conformance/semantic-derive.js';
import type { SemanticProposalRecord } from '../../db/store.js';

/** The Check Run name the Action posts; must match github-action `report.ts`. */
export const A11Y_FIXER_CHECK_NAME = 'a11y-fixer';

/** The Check Run name the runtime sensor posts; must match github-action `sensor-report.ts`. */
export const A11Y_FIXER_SENSOR_CHECK_NAME = 'a11y-fixer-runtime';
/** The Check Run name the focus-visible sensor posts; must match github-action `focus-visible-report.ts`. */
export const A11Y_FIXER_FOCUS_VISIBLE_CHECK_NAME = 'a11y-fixer-focus-visible';
/** The Check Run name the no-keyboard-trap sensor posts; must match github-action `no-keyboard-trap-report.ts`. */
export const A11Y_FIXER_NO_KEYBOARD_TRAP_CHECK_NAME = 'a11y-fixer-no-keyboard-trap';
/** The Check Run name the focus-order sensor posts; must match github-action `focus-order-report.ts`. */
export const A11Y_FIXER_FOCUS_ORDER_CHECK_NAME = 'a11y-fixer-focus-order';
/** The Check Run name the non-text-contrast sensor posts; must match github-action `non-text-contrast-report.ts`. */
export const A11Y_FIXER_NON_TEXT_CONTRAST_CHECK_NAME = 'a11y-fixer-non-text-contrast';
/** The Check Run name the error-identification sensor posts; must match github-action `error-identification-report.ts`. */
export const A11Y_FIXER_ERROR_IDENTIFICATION_CHECK_NAME = 'a11y-fixer-error-identification';
/** The Check Run name the hover/focus sensor posts; must match github-action `hover-focus-report.ts`. */
export const A11Y_FIXER_HOVER_FOCUS_CHECK_NAME = 'a11y-fixer-hover-focus';

/** The Check Run name the alt-text agent posts; must match github-action `semantic-report.ts`. */
export const A11Y_FIXER_SEMANTIC_CHECK_NAME = 'a11y-fixer-semantic';

/**
 * Accepted scan-contract schemas. v1 carries violations only (fail-only claims);
 * v2 adds engine + version + scanPath, which unlock `pass` claims. Both are
 * accepted so the ledger keeps ingesting while the Action is upgraded v1 -> v2.
 */
const SCAN_REPORT_SCHEMAS = new Set(['a11y-fixer.scan/1', 'a11y-fixer.scan/2']);

/** Conformance signing config; when provided, the handler appends ledger claims. */
export interface ConformanceConfig {
  /** PKCS#8 PEM of the dedicated CONFORMANCE_SIGNING_KEY. */
  signingKeyPem: string;
  /** Keyring id for the signing key (verifiers look the public key up by this). */
  keyId: string;
}

interface ScanReportLocation {
  path: string;
  line: number;
}
interface ScanReportViolation {
  id: string;
  wcagId: string;
  impact: string;
  description: string;
  helpUrl: string;
  locations: ScanReportLocation[];
}
interface ScanReport {
  schema: string;
  counts: { critical: number; serious: number; moderate: number; minor: number; total: number };
  truncated: boolean;
  violations: ScanReportViolation[];
  /** v2 only: the scanning engine, its version, and the scan path. null on v1. */
  engine: string | null;
  engineVersion: string | null;
  scanPath: ScanPath | null;
}

function parseScanPath(v: unknown): ScanPath | null {
  return v === 'html' || v === 'jsx' || v === 'markdown' ? v : null;
}

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

function parseLocations(raw: unknown): ScanReportLocation[] {
  if (!Array.isArray(raw)) return [];
  const out: ScanReportLocation[] = [];
  for (const loc of raw) {
    if (isObject(loc) && typeof loc.path === 'string' && typeof loc.line === 'number') {
      out.push({ path: loc.path, line: loc.line });
    }
  }
  return out;
}

function parseViolations(raw: unknown): ScanReportViolation[] {
  if (!Array.isArray(raw)) return [];
  const out: ScanReportViolation[] = [];
  for (const v of raw) {
    if (
      isObject(v) &&
      typeof v.id === 'string' &&
      typeof v.wcagId === 'string' &&
      typeof v.impact === 'string' &&
      typeof v.description === 'string' &&
      typeof v.helpUrl === 'string'
    ) {
      out.push({
        id: v.id,
        wcagId: v.wcagId,
        impact: v.impact,
        description: v.description,
        helpUrl: v.helpUrl,
        locations: parseLocations(v.locations),
      });
    }
  }
  return out;
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : 0;
}

/**
 * Parse + validate the embedded scan contract. Returns null (never throws) for
 * absent, non-JSON, or wrong/unknown-schema text so the caller falls back to the
 * annotation count.
 */
export function parseScanReport(text: string | null | undefined): ScanReport | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || typeof raw.schema !== 'string' || !SCAN_REPORT_SCHEMAS.has(raw.schema)) {
    return null;
  }
  const counts = isObject(raw.counts) ? raw.counts : {};
  return {
    schema: raw.schema,
    counts: {
      critical: num(counts.critical),
      serious: num(counts.serious),
      moderate: num(counts.moderate),
      minor: num(counts.minor),
      total: num(counts.total),
    },
    truncated: raw.truncated === true,
    violations: parseViolations(raw.violations),
    engine: typeof raw.engine === 'string' ? raw.engine : null,
    engineVersion: typeof raw.engineVersion === 'string' ? raw.engineVersion : null,
    scanPath: parseScanPath(raw.scanPath),
  };
}

/** Flatten a parsed report into the (one-row-per-location) shape deriveClaims wants. */
function toDerivableScan(report: ScanReport, repoId: number, headSha: string, assertedAt: string): DerivableScan {
  const violations = [] as DerivableScan['violations'];
  for (const v of report.violations) {
    if (v.locations.length === 0) {
      violations.push({ ruleId: v.id, wcagId: v.wcagId, impact: v.impact, path: null, line: null });
      continue;
    }
    for (const loc of v.locations) {
      violations.push({ ruleId: v.id, wcagId: v.wcagId, impact: v.impact, path: loc.path, line: loc.line });
    }
  }
  return {
    repoId,
    headSha,
    assertedAt,
    truncated: report.truncated,
    engine: report.engine,
    engineVersion: report.engineVersion,
    scanPath: report.scanPath,
    violations,
  };
}

/** Flatten a parsed report to violation rows (one per source location; one with
 * null path/line when a violation has none, e.g. URL-only scans). */
function toViolationRecords(report: ScanReport): ViolationRecord[] {
  const rows: ViolationRecord[] = [];
  for (const v of report.violations) {
    if (v.locations.length === 0) {
      rows.push({ ruleId: v.id, wcagId: v.wcagId, impact: v.impact, description: v.description, helpUrl: v.helpUrl, path: null, line: null });
      continue;
    }
    for (const loc of v.locations) {
      rows.push({ ruleId: v.id, wcagId: v.wcagId, impact: v.impact, description: v.description, helpUrl: v.helpUrl, path: loc.path, line: loc.line });
    }
  }
  return rows;
}

export async function handleCheckRun(
  event: CheckRunEvent,
  store: Store,
  now: () => Date = () => new Date(),
  conformance?: ConformanceConfig,
): Promise<void> {
  if (event.action !== 'completed') return;

  const run = event.check_run;
  if (
    run.name !== A11Y_FIXER_CHECK_NAME &&
    run.name !== A11Y_FIXER_SENSOR_CHECK_NAME &&
    run.name !== A11Y_FIXER_FOCUS_VISIBLE_CHECK_NAME &&
    run.name !== A11Y_FIXER_NO_KEYBOARD_TRAP_CHECK_NAME &&
    run.name !== A11Y_FIXER_FOCUS_ORDER_CHECK_NAME &&
    run.name !== A11Y_FIXER_NON_TEXT_CONTRAST_CHECK_NAME &&
    run.name !== A11Y_FIXER_ERROR_IDENTIFICATION_CHECK_NAME &&
    run.name !== A11Y_FIXER_HOVER_FOCUS_CHECK_NAME &&
    run.name !== A11Y_FIXER_SEMANTIC_CHECK_NAME
  ) {
    return;
  }

  const installationId = event.installation?.id;
  if (installationId === undefined) return;

  // Runtime sensor runs post a separate check carrying raw route-change facts. We
  // re-judge and append `runtime` claims; no scans/violations row (that table is
  // the static scanner's). Fatal-safe like the scanner path.
  if (run.name === A11Y_FIXER_SENSOR_CHECK_NAME) {
    if (!conformance) return;
    const sensorReport = parseSensorReport(run.output?.text);
    if (!sensorReport) return;
    try {
      const assertedAt = run.completed_at ?? now().toISOString();
      const drafts = sensorDerive(sensorReport, event.repository.id, assertedAt);
      if (drafts.length > 0) {
        await writeClaims({
          store,
          drafts,
          signingKeyPem: conformance.signingKeyPem,
          keyId: conformance.keyId,
        });
      }
    } catch (err) {
      console.error('[conformance] runtime claim append failed for check_run', run.id, err);
    }
    return;
  }

  // The focus-visible sensor posts a separate check carrying raw per-page focus
  // facts (2.4.7). Re-judge and append `runtime` claims; no scans/violations row.
  // Fatal-safe like the route sensor path.
  if (run.name === A11Y_FIXER_FOCUS_VISIBLE_CHECK_NAME) {
    if (!conformance) return;
    const report = parseFocusVisibleReport(run.output?.text);
    if (!report) return;
    try {
      const assertedAt = run.completed_at ?? now().toISOString();
      const drafts = focusVisibleDerive(report, event.repository.id, assertedAt);
      if (drafts.length > 0) {
        await writeClaims({
          store,
          drafts,
          signingKeyPem: conformance.signingKeyPem,
          keyId: conformance.keyId,
        });
      }
    } catch (err) {
      console.error('[conformance] focus-visible claim append failed for check_run', run.id, err);
    }
    return;
  }

  // The no-keyboard-trap sensor posts a separate check carrying raw per-page Tab-walk
  // facts (2.1.2). Re-judge and append `runtime` claims; no scans/violations row.
  // Fatal-safe like the other sensor paths.
  if (run.name === A11Y_FIXER_NO_KEYBOARD_TRAP_CHECK_NAME) {
    if (!conformance) return;
    const report = parseNoKeyboardTrapReport(run.output?.text);
    if (!report) return;
    try {
      const assertedAt = run.completed_at ?? now().toISOString();
      const drafts = noKeyboardTrapDerive(report, event.repository.id, assertedAt);
      if (drafts.length > 0) {
        await writeClaims({
          store,
          drafts,
          signingKeyPem: conformance.signingKeyPem,
          keyId: conformance.keyId,
        });
      }
    } catch (err) {
      console.error('[conformance] no-keyboard-trap claim append failed for check_run', run.id, err);
    }
    return;
  }

  // The focus-order sensor posts a separate check carrying raw per-page focus-order
  // facts (2.4.3). Re-judge and append `runtime` claims; no scans/violations row.
  // Fatal-safe like the other sensor paths.
  if (run.name === A11Y_FIXER_FOCUS_ORDER_CHECK_NAME) {
    if (!conformance) return;
    const report = parseFocusOrderReport(run.output?.text);
    if (!report) return;
    try {
      const assertedAt = run.completed_at ?? now().toISOString();
      const drafts = focusOrderDerive(report, event.repository.id, assertedAt);
      if (drafts.length > 0) {
        await writeClaims({
          store,
          drafts,
          signingKeyPem: conformance.signingKeyPem,
          keyId: conformance.keyId,
        });
      }
    } catch (err) {
      console.error('[conformance] focus-order claim append failed for check_run', run.id, err);
    }
    return;
  }

  // The non-text-contrast sensor posts a separate check carrying raw per-page
  // measured-contrast facts (1.4.11). Re-judge and append `runtime` claims; no
  // scans/violations row. Fatal-safe like the other sensor paths.
  if (run.name === A11Y_FIXER_NON_TEXT_CONTRAST_CHECK_NAME) {
    if (!conformance) return;
    const report = parseNonTextContrastReport(run.output?.text);
    if (!report) return;
    try {
      const assertedAt = run.completed_at ?? now().toISOString();
      const drafts = nonTextContrastDerive(report, event.repository.id, assertedAt);
      if (drafts.length > 0) {
        await writeClaims({
          store,
          drafts,
          signingKeyPem: conformance.signingKeyPem,
          keyId: conformance.keyId,
        });
      }
    } catch (err) {
      console.error('[conformance] non-text-contrast claim append failed for check_run', run.id, err);
    }
    return;
  }

  // The error-identification sensor posts a separate check carrying raw per-form
  // invalid-submit facts (3.3.1). Re-judge and append `runtime` claims; no
  // scans/violations row. Fatal-safe like the other sensor paths.
  if (run.name === A11Y_FIXER_ERROR_IDENTIFICATION_CHECK_NAME) {
    if (!conformance) return;
    const report = parseErrorIdentificationReport(run.output?.text);
    if (!report) return;
    try {
      const assertedAt = run.completed_at ?? now().toISOString();
      const drafts = errorIdentificationDerive(report, event.repository.id, assertedAt);
      if (drafts.length > 0) {
        await writeClaims({
          store,
          drafts,
          signingKeyPem: conformance.signingKeyPem,
          keyId: conformance.keyId,
        });
      }
    } catch (err) {
      console.error('[conformance] error-identification claim append failed for check_run', run.id, err);
    }
    return;
  }

  // The hover/focus sensor posts a separate check carrying raw per-trigger
  // hover/focus facts (1.4.13). Re-judge and append `runtime` claims; no
  // scans/violations row. Fatal-safe like the other sensor paths.
  if (run.name === A11Y_FIXER_HOVER_FOCUS_CHECK_NAME) {
    if (!conformance) return;
    const report = parseHoverFocusReport(run.output?.text);
    if (!report) return;
    try {
      const assertedAt = run.completed_at ?? now().toISOString();
      const drafts = hoverFocusDerive(report, event.repository.id, assertedAt);
      if (drafts.length > 0) {
        await writeClaims({
          store,
          drafts,
          signingKeyPem: conformance.signingKeyPem,
          keyId: conformance.keyId,
        });
      }
    } catch (err) {
      console.error('[conformance] hover-focus claim append failed for check_run', run.id, err);
    }
    return;
  }

  // The alt-text agent posts a separate check carrying UNTRUSTED alt-text proposals
  // (meaningful-alt is semantic: no deterministic/runtime producer can decide it).
  // The backend re-applies the veto floor and appends `semantic` claims (confidence
  // < 1). No scans/violations row. Fatal-safe like the other producer paths.
  if (run.name === A11Y_FIXER_SEMANTIC_CHECK_NAME) {
    if (!conformance) return;
    const semanticReport = parseSemanticReport(run.output?.text);
    if (!semanticReport) return;
    // Veto-reason distribution + self-reported-vs-gated confidence drift, observable
    // per report in logs (no schema change). Feeds the override-rate calibration (#103).
    console.info(
      '[semantic-telemetry]',
      JSON.stringify({
        repoId: event.repository.id,
        installationId,
        runId: run.id,
        ...semanticTelemetry(semanticReport),
      }),
    );
    try {
      const assertedAt = run.completed_at ?? now().toISOString();
      const derivations = deriveSemantic(semanticReport, event.repository.id, assertedAt);
      if (derivations.length > 0) {
        const signed = await writeClaims({
          store,
          drafts: derivations.map(d => d.draft),
          signingKeyPem: conformance.signingKeyPem,
          keyId: conformance.keyId,
        });
        // Correlate each signed claim back to its proposal by (subject, criterion)
        // — unique per image — and queue the ones that cleared the threshold T.
        const idBySubject = new Map(signed.map(c => [`${c.subjectKey}\u0000${c.criterion}`, c.id]));
        for (const { proposal } of derivations) {
          if (!proposal.queued) continue; // below T: claimed but flagged, not queued
          const claimId = idBySubject.get(`${proposal.subjectKey}\u0000${proposal.criterion}`);
          if (!claimId) continue;
          const record: SemanticProposalRecord = {
            id: randomUUID(),
            repoId: event.repository.id,
            installationId,
            claimId,
            subjectKey: proposal.subjectKey,
            criterion: proposal.criterion,
            path: proposal.path,
            locator: proposal.locator,
            altText: proposal.altText,
            rationale: proposal.rationale,
            confidence: proposal.confidence,
            selfReportedConfidence: proposal.selfReportedConfidence,
            diff: proposal.diff,
            model: proposal.model,
            status: 'queued',
            decidedBy: null,
            editedValue: null,
            createdAt: assertedAt,
            decidedAt: null,
          };
          await store.insertSemanticProposal(record);
        }
      }
    } catch (err) {
      console.error('[conformance] semantic claim append failed for check_run', run.id, err);
    }
    return;
  }

  // The embedded contract gives the exact total (and per-violation detail); when
  // it's absent, fall back to the Check Run's annotation count.
  const report = parseScanReport(run.output?.text);
  const violationCount = report ? report.counts.total : run.output?.annotations_count ?? 0;

  const record: ScanRecord = {
    checkRunId: run.id,
    repoId: event.repository.id,
    installationId,
    headSha: run.head_sha,
    prNumber: run.pull_requests?.[0]?.number ?? null,
    conclusion: run.conclusion,
    violationCount,
    createdAt: run.completed_at ?? now().toISOString(),
  };

  await store.upsertScan(record);
  if (report) await store.replaceViolations(run.id, toViolationRecords(report));

  // Conformance ledger: derive signed claims from the scan and append them.
  // Only runs when a signing key is configured; a scan with no parsed contract
  // yields no claims. Fatal-safe: ledger failures must not drop the scan record,
  // so they are caught and logged, not rethrown.
  if (conformance && report) {
    try {
      const drafts = deriveClaims(
        toDerivableScan(report, event.repository.id, run.head_sha, record.createdAt),
      );
      if (drafts.length > 0) {
        await writeClaims({
          store,
          drafts,
          signingKeyPem: conformance.signingKeyPem,
          keyId: conformance.keyId,
        });
      }
    } catch (err) {
      console.error('[conformance] claim append failed for check_run', run.id, err);
    }
  }
}
