// Turn an AI alt-text PROPOSAL report into conformance claim drafts — the
// `semantic`-method analog of ledger-derive.ts (deterministic) and
// sensor-derive.ts (runtime). The generator (an AI model in the Action) is
// UNTRUSTED: its report carries a proposal and a SELF-REPORTED confidence, never
// a verdict the backend must honor. This module is the backend trust gate:
//   1. it re-validates the proposal shape (rejecting malformed/forged proposals, A9);
//   2. it RE-APPLIES the deterministic veto floor server-side (the same pure
//      `altTextVeto` the Action ran), so a confidently-wrong model cannot talk its
//      way past "it had nothing to go on" — the veto only ever lowers confidence;
//   3. it emits `semantic` claims with confidence < 1 (claim.ts invariant), which
//      are categorically below the warranty floor and reach warranted state ONLY
//      through a superseding `human` claim from the approval queue (PR2).
//
// A semantic claim is emitted at (page path, image locator, criterion) granularity
// on `component:` subjects. See docs/conformance/phase-3-agent-plan.md.
// Import the proposal contract + veto floor from the PURE `@a11y-fixer/core/semantic`
// subpath, NOT the main barrel (which pulls in the component scanner a Next.js
// server bundle can't resolve) — same discipline as sensor-derive.ts.
import {
  altTextVeto,
  gatedConfidence,
  ALT_TEXT_CRITERION,
  SEMANTIC_PROPOSAL_SCHEMA,
  SEMANTIC_QUEUE_THRESHOLD,
  type AltTextProposal,
  type AltTextProposalReport,
  type VetoReason,
} from '@a11y-fixer/core/semantic';
import { componentSubjectKey } from './claim.js';
import type { ClaimDraft } from './ledger.js';
import { levelOf } from './wcag-matrix.js';

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/** Strictly validate one proposal (A9). Returns the typed proposal, or null. */
function parseProposal(v: unknown): AltTextProposal | null {
  if (!isObject(v)) return null;
  if (typeof v.path !== 'string' || !v.path) return null;
  if (typeof v.locator !== 'string' || !v.locator) return null;
  if (typeof v.altText !== 'string') return null;
  if (typeof v.confidence !== 'number') return null;
  if (typeof v.rationale !== 'string') return null;
  if (typeof v.context !== 'string') return null;
  if (!(v.filename === null || typeof v.filename === 'string')) return null;
  const diff = typeof v.diff === 'string' ? v.diff : null;
  return {
    path: v.path,
    locator: v.locator,
    altText: v.altText,
    confidence: v.confidence,
    rationale: v.rationale,
    context: v.context,
    filename: v.filename as string | null,
    diff,
  };
}

/**
 * Parse + validate the proposal report embedded in the check-run output. Returns
 * null (never throws) for absent/non-JSON/wrong-schema text; proposals that fail
 * shape validation are dropped individually so one forged proposal can't poison
 * the rest.
 */
export function parseSemanticReport(text: string | null | undefined): AltTextProposalReport | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.schema !== SEMANTIC_PROPOSAL_SCHEMA) return null;
  const proposalsRaw = Array.isArray(raw.proposals) ? raw.proposals : [];
  const proposals: AltTextProposal[] = [];
  for (const p of proposalsRaw) {
    const parsed = parseProposal(p);
    if (parsed) proposals.push(parsed);
  }
  return {
    schema: raw.schema,
    agent: typeof raw.agent === 'string' ? raw.agent : null,
    agentVersion: typeof raw.agentVersion === 'string' ? raw.agentVersion : null,
    proposals,
  };
}

/** The human-facing view of one gated proposal, for the approval queue (PR2). */
export interface SemanticProposalDraft {
  subjectKey: string;
  criterion: string;
  path: string;
  locator: string;
  altText: string;
  rationale: string;
  /** Backend-gated confidence (authoritative, in [0,1)). */
  confidence: number;
  /** The model's UNTRUSTED self-report, kept for audit + override calibration. */
  selfReportedConfidence: number;
  diff: string | null;
  /** The producing agent + version, for per-model override-rate. */
  model: string;
  /** True when the gated confidence >= the queue-admission threshold T. */
  queued: boolean;
}

/** A claim draft paired with the human-facing proposal it came from. */
export interface SemanticDerivation {
  draft: ClaimDraft;
  proposal: SemanticProposalDraft;
}

/**
 * Derive claim drafts + their human-facing proposals from a validated report.
 * `repoId` is the TRUSTED webhook repo id (never the report); `assertedAt` is the
 * check-run completion time so a redelivered report produces byte-identical claims.
 *
 * Per proposal the backend re-runs the veto floor and gates the confidence. A
 * vetoed or zero-belief proposal produces NO claim — the agent declines and the
 * scanner's deterministic `fail` stands (honest "found, not guessed"). A proposal
 * the agent positively believes resolves 1.1.1 becomes a `semantic` `pass` claim
 * at the gated confidence (< 1), never warranted until a human supersedes it. The
 * `queued` flag marks whether it clears the admission threshold T (>= T → shown in
 * the approval queue; below T → claimed but flagged, not queued).
 */
export function deriveSemantic(
  report: AltTextProposalReport,
  repoId: number,
  assertedAt: string,
  threshold: number = SEMANTIC_QUEUE_THRESHOLD,
): SemanticDerivation[] {
  const assertedBy =
    report.agent && report.agentVersion ? `${report.agent}/${report.agentVersion}` : 'alt-text-agent';
  const level = levelOf(ALT_TEXT_CRITERION);
  if (!level) return []; // criterion not in the 2.2 catalog: can't type a claim
  const out: SemanticDerivation[] = [];
  // A single node (path+locator → subjectKey) can hold exactly ONE alt-text claim.
  // An untrusted report (A9) may carry two proposals for the same node; a second
  // would mint a duplicate subject that collapses claim→proposal correlation in the
  // ingest Map (check-run.ts) and self-supersedes in the chain (ledger.ts). Drop the
  // later duplicate INDIVIDUALLY (first-wins), like parseProposal drops malformed
  // ones — one forged/duplicate proposal can't poison the rest. Tracked only among
  // CLAIM-PRODUCING proposals (after the veto `continue`), so a valid proposal for a
  // node whose earlier proposal was vetoed to 0 is never lost.
  const seen = new Set<string>();

  for (const proposal of report.proposals) {
    const veto = altTextVeto({
      altText: proposal.altText,
      context: proposal.context,
      filename: proposal.filename,
    });
    const confidence = gatedConfidence(proposal.confidence, veto);
    // No positive belief after the veto floor → decline; the deterministic
    // violation stands, flagged not guessed.
    if (confidence <= 0) continue;

    const subjectKey = componentSubjectKey(repoId, proposal.path, proposal.locator);
    if (seen.has(subjectKey)) continue; // duplicate node in one report: first-wins
    seen.add(subjectKey);
    out.push({
      draft: {
        body: {
          subjectKind: 'component',
          subjectKey,
          criterion: ALT_TEXT_CRITERION,
          wcagVersion: '2.2',
          level,
          state: 'pass',
          method: 'semantic',
          confidence,
          assertedBy,
          assertedAt,
        },
        evidence: {
          type: 'agent-rationale',
          producerVersion: assertedBy,
          blob: {
            altText: proposal.altText,
            rationale: proposal.rationale,
            selfReportedConfidence: proposal.confidence,
            diff: proposal.diff ?? null,
          },
        },
      },
      proposal: {
        subjectKey,
        criterion: ALT_TEXT_CRITERION,
        path: proposal.path,
        locator: proposal.locator,
        altText: proposal.altText,
        rationale: proposal.rationale,
        confidence,
        selfReportedConfidence: proposal.confidence,
        diff: proposal.diff ?? null,
        model: assertedBy,
        queued: confidence >= threshold,
      },
    });
  }

  return out;
}

/** All veto reasons, for a dense zero-filled telemetry histogram. */
const VETO_REASONS: readonly VetoReason[] = [
  'empty-context',
  'degenerate-output',
  'low-signal',
  'filename-only',
];

/**
 * Observability over one proposal report: how often the veto floor fired and on
 * what, and how far the model's UNTRUSTED self-reported confidence drifted above
 * the backend-gated value. Feeds the override-rate calibration signal (#103) and
 * surfaces miscalibration without trusting the model's own number.
 */
export interface SemanticTelemetry {
  /** Proposals in the report. */
  total: number;
  /** Proposals the veto floor rejected. */
  vetoed: number;
  /** Proposals that produced a claim (gated confidence > 0). */
  admitted: number;
  /** Admitted proposals that also cleared the admission threshold T. */
  queued: number;
  /**
   * Admitted proposals DROPPED as duplicates because an earlier admitted proposal
   * already claimed the same node (path+locator). The number of claims actually
   * emitted is `admitted - duplicateSubjects` (see {@link deriveSemantic} first-wins
   * dedup). A non-zero value flags a malformed/forged report (A9) or a producer bug.
   */
  duplicateSubjects: number;
  /** Per-reason veto counts (dense; every reason present, zero-filled). */
  vetoReasons: Record<VetoReason, number>;
  /**
   * The self-reported confidence the veto floor discarded, over ALL proposals — the
   * miscalibration signal. A vetoed proposal contributes its full self-report (the
   * "confidently-wrong" tell); an admitted one contributes 0, so the 0.99 warranty
   * ceiling that `gatedConfidence` clamps to never shows up as drift. `count` is the
   * number of proposals the drift is averaged over (`total`).
   */
  drift: { count: number; mean: number; max: number };
}

/**
 * Aggregate veto + confidence-drift telemetry for a report. PURE — re-runs the
 * SAME `altTextVeto` + `gatedConfidence` the backend gate ({@link deriveSemantic})
 * uses, so the numbers can never diverge from what was actually claimed. Does not
 * read or write the ledger; the caller decides where to emit it.
 */
export function semanticTelemetry(
  report: AltTextProposalReport,
  threshold: number = SEMANTIC_QUEUE_THRESHOLD,
): SemanticTelemetry {
  const vetoReasons = Object.fromEntries(VETO_REASONS.map(r => [r, 0])) as Record<
    VetoReason,
    number
  >;
  let vetoed = 0;
  let admitted = 0;
  let queued = 0;
  let duplicateSubjects = 0;
  let driftSum = 0;
  let driftMax = 0;
  // subjectKeys of admitted proposals, to count the node collisions deriveSemantic
  // drops. Reuse componentSubjectKey (fixed repoId) so this key can NEVER drift from
  // the real dedup key — a crafted path/locator (e.g. a locator containing '|node:')
  // that collides under componentSubjectKey must collide here too (A9).
  const seen = new Set<string>();

  for (const proposal of report.proposals) {
    const veto = altTextVeto({
      altText: proposal.altText,
      context: proposal.context,
      filename: proposal.filename,
    });
    const confidence = gatedConfidence(proposal.confidence, veto);
    if (veto.vetoed && veto.reason) {
      vetoed += 1;
      vetoReasons[veto.reason] += 1;
    } else if (confidence > 0) {
      admitted += 1;
      const node = componentSubjectKey(0, proposal.path, proposal.locator);
      if (seen.has(node)) duplicateSubjects += 1;
      else {
        seen.add(node);
        if (confidence >= threshold) queued += 1;
      }
    }
    // Drift is the self-report the VETO floor threw away: a proposal the model was
    // sure of but the floor rejected is the miscalibration we most want to watch.
    // Measured against the veto decision ALONE — the 0.99 warranty-ceiling clamp
    // inside gatedConfidence is not miscalibration, so an admitted proposal
    // contributes 0 even when it self-reported above the ceiling.
    const self = Number.isFinite(proposal.confidence)
      ? Math.min(1, Math.max(0, proposal.confidence))
      : 0;
    const drift = veto.vetoed ? self : 0;
    driftSum += drift;
    if (drift > driftMax) driftMax = drift;
  }

  const total = report.proposals.length;
  return {
    total,
    vetoed,
    admitted,
    queued,
    duplicateSubjects,
    vetoReasons,
    drift: {
      count: total,
      mean: total > 0 ? driftSum / total : 0,
      max: driftMax,
    },
  };
}

/**
 * The claim drafts alone (back-compat with the PR1 producer wiring). A thin view
 * over {@link deriveSemantic}.
 */
export function semanticDerive(
  report: AltTextProposalReport,
  repoId: number,
  assertedAt: string,
): ClaimDraft[] {
  return deriveSemantic(report, repoId, assertedAt).map(d => d.draft);
}
