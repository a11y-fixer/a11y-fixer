// The remediation half of the warranted SLA (Phase 4, #85).
//
// The state promise says a covered (subject, criterion) is pass/human-reviewed as
// of the signed snapshot. The REMEDIATION promise is the SLA: if a covered pair
// regresses to `fail`, it is remediated (returned to a covered state) within
// SLA_WINDOW — and the ledger proves both ends with timestamps. Detection is the
// regressing `fail` claim's assertedAt; the fix is the superseding covered claim's
// assertedAt. Both already live on the per-subject claim chain, so this is derived
// on read (like flow-regression.ts) — no incident table, no migration.
//
// This generalizes flow-regression.ts beyond `flow:` subjects (pages/components
// too) and keys the pre-regression state on the warranty floor (crossesFloor),
// so a `human-reviewed → fail` regression counts, not just `pass → fail`.
import type { Store, SignedClaimRecord } from '../db/store.js';
import type { PublicKeyring } from './claim.js';
import { verifyLedger } from './ledger.js';
import { claimCrossesFloor } from './warranty-scope.js';

// ─────────────────────────────────────────────────────────────────────────────
// PLACEHOLDER — not legally ratified. docs/conformance/phase-4-warranty-plan.md
// carries SLA_WINDOW as an unfilled sign-off item ("SLA_WINDOW set to: _(unfilled)_").
// The real value is a business/counsel input. Until it is set, this default is a
// working stand-in; override it at runtime with the SLA_WINDOW_DAYS env var so
// nothing has to recompile when counsel rules. Do NOT present this as warranted.
export const DEFAULT_SLA_WINDOW_DAYS = 7;

const DAY_MS = 86_400_000;

/** The SLA remediation window in ms: SLA_WINDOW_DAYS env override, else the placeholder. */
export function slaWindowMsFromEnv(env: NodeJS.ProcessEnv = process.env): number {
  const raw = env.SLA_WINDOW_DAYS;
  const days = raw != null && raw.trim() !== '' ? Number(raw) : DEFAULT_SLA_WINDOW_DAYS;
  if (!Number.isFinite(days) || days <= 0) return DEFAULT_SLA_WINDOW_DAYS * DAY_MS;
  return Math.round(days * DAY_MS);
}

export type SlaStatus = 'open' | 'breached' | 'remediated-in-time' | 'remediated-late';

/** A warranted pair that regressed to `fail`, with its SLA clock resolved. */
export interface SlaIncident {
  subjectKey: string;
  criterion: string;
  /** assertedAt of the first `fail` of the regressing run — the detection time. */
  detectedAt: string;
  /** assertedAt of the covered claim it regressed from. */
  priorCoveredAt: string;
  /** detectedAt + SLA_WINDOW: when remediation is due. */
  deadline: string;
  /** assertedAt of the covered claim that remediated it, or null while still open. */
  remediatedAt: string | null;
  status: SlaStatus;
}

type MinimalClaim = Pick<SignedClaimRecord, 'criterion' | 'state' | 'method' | 'confidence' | 'assertedAt'>;

/**
 * Resolve the SLA incident for one criterion on a single (already-verified) chain,
 * given its claims in append order. Returns the MOST RECENT covered→fail
 * regression and its remediation outcome, or null when there is no such regression
 * (never covered, standing failure from genesis, or current coverage with no prior
 * regression). `now`/`windowMs` are injectable for testing.
 */
export function detectSlaIncident(
  subjectKey: string,
  criterion: string,
  claims: MinimalClaim[],
  now: Date,
  windowMs: number,
): SlaIncident | null {
  const series = claims.filter(c => c.criterion === criterion);
  if (series.length < 2) return null;

  // Most recent transition INTO fail whose immediately-prior claim was covered.
  // Keying on the immediately-prior claim is strict: a covered→not-evaluated→fail
  // path already lost coverage at not-evaluated, so it is not a warranted regression.
  let eventIdx = -1;
  for (let i = 1; i < series.length; i++) {
    if (series[i].state === 'fail' && series[i - 1].state !== 'fail' && claimCrossesFloor(series[i - 1])) {
      eventIdx = i;
    }
  }
  if (eventIdx === -1) return null;

  const detectedAt = series[eventIdx].assertedAt;
  const priorCoveredAt = series[eventIdx - 1].assertedAt;
  const deadline = new Date(new Date(detectedAt).getTime() + windowMs).toISOString();

  // Remediation = the first covered claim after the regression (back inside scope).
  let remediatedAt: string | null = null;
  for (let j = eventIdx + 1; j < series.length; j++) {
    if (claimCrossesFloor(series[j])) {
      remediatedAt = series[j].assertedAt;
      break;
    }
  }

  let status: SlaStatus;
  if (remediatedAt != null) {
    const tookMs = new Date(remediatedAt).getTime() - new Date(detectedAt).getTime();
    status = tookMs <= windowMs ? 'remediated-in-time' : 'remediated-late';
  } else {
    status = now.getTime() > new Date(deadline).getTime() ? 'breached' : 'open';
  }

  return { subjectKey, criterion, detectedAt, priorCoveredAt, deadline, remediatedAt, status };
}

/**
 * Scan the ledger for SLA incidents across every subject (all kinds). Only
 * VERIFIED chains are considered — a tampered chain reports nothing here (the
 * chain-tamper alert surfaces it instead). `subjectKeys` may scope the scan to one
 * installation's subjects. Sorted most-urgent first: breached, then open, then
 * remediated-late, then remediated-in-time; ties broken by detection time (newest
 * first) then subject/criterion.
 */
export async function slaIncidents(
  store: Store,
  keyring: PublicKeyring,
  subjectKeys?: string[],
  now: Date = new Date(),
  windowMs: number = slaWindowMsFromEnv(),
): Promise<SlaIncident[]> {
  const keys = [...(subjectKeys ?? (await store.listSubjectKeys()))].sort((a, b) => a.localeCompare(b));

  const out: SlaIncident[] = [];
  for (const subjectKey of keys) {
    const verdict = await verifyLedger(store, subjectKey, keyring);
    if (!verdict.ok) continue;
    const claims = await store.listClaims(subjectKey);
    const criteria = new Set(claims.map(c => c.criterion));
    for (const criterion of [...criteria].sort((a, b) => a.localeCompare(b))) {
      const incident = detectSlaIncident(subjectKey, criterion, claims, now, windowMs);
      if (incident) out.push(incident);
    }
  }

  const rank: Record<SlaStatus, number> = { breached: 0, open: 1, 'remediated-late': 2, 'remediated-in-time': 3 };
  out.sort(
    (a, b) =>
      rank[a.status] - rank[b.status] ||
      b.detectedAt.localeCompare(a.detectedAt) ||
      a.subjectKey.localeCompare(b.subjectKey) ||
      a.criterion.localeCompare(b.criterion),
  );
  return out;
}
