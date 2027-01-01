// Turn an AI semantic PROPOSAL report into conformance claim drafts — the
// `semantic`-method analog of ledger-derive.ts (deterministic) and
// sensor-derive.ts (runtime). The generator (an AI model in the Action) is
// UNTRUSTED: its report carries a proposal and a SELF-REPORTED confidence, never
// a verdict the backend must honor. This module is the backend trust gate:
//   1. it re-validates the proposal shape (rejecting malformed/forged proposals, A9);
//   2. it RE-APPLIES the deterministic veto floor server-side (the same pure
//      per-criterion veto the Action ran), so a confidently-wrong model cannot talk
//      its way past "it had nothing to go on" — the veto only ever lowers confidence;
//   3. it emits `semantic` claims with confidence < 1 (claim.ts invariant), which
//      are categorically below the warranty floor and reach warranted state ONLY
//      through a superseding `human` claim from the approval queue.
//
// This gate is CRITERION-AGNOSTIC: one path serves 1.1.1 (meaningful alt text) and
// 2.4.4 (link purpose), routing each proposal to its criterion's veto floor via the
// shared dispatchers in `@a11y-fixer/core/semantic`. A semantic claim is emitted at
// (page path, node locator, criterion) granularity on `component:` subjects. The
// claim/ledger/approval spine is unchanged — only this derive module is multi-criterion.
// See docs/conformance/phase-3-agent-plan.md + phase-3-next-semantic-criterion.md.
import {
  semanticVeto,
  semanticValue,
  semanticCriterionOf,
  gatedConfidence,
  ALT_TEXT_CRITERION,
  LINK_PURPOSE_CRITERION,
  LINK_PURPOSE_LINK_ONLY_CRITERION,
  SENSORY_CHARACTERISTICS_CRITERION,
  DESCRIPTIVE_TEXT_CRITERION,
  IMAGES_OF_TEXT_CRITERION,
  ERROR_SUGGESTION_CRITERION,
  SEMANTIC_PROPOSAL_SCHEMA,
  SEMANTIC_QUEUE_THRESHOLD,
  type SemanticProposal,
  type VetoReason,
} from '@a11y-fixer/core/semantic';
import { componentSubjectKey } from './claim.js';
import type { ClaimDraft } from './ledger.js';
import { levelOf } from './wcag-matrix.js';

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null;
}

/**
 * Per-criterion queue-admission threshold overrides. 1.4.5 (images of text) is
 * forced to T = 0 — EVERY admitted proposal is routed to a human — because it is
 * the one criterion whose decisive input is PIXELS the backend never sees, so the
 * deterministic veto floor cannot re-verify it. The human queue, not the floor, is
 * the authority there; a below-default-T silent semantic pass would be unreviewed.
 * See `@a11y-fixer/core/semantic`'s images-of-text contract.
 */
const QUEUE_THRESHOLD_OVERRIDES: Readonly<Record<string, number>> = {
  [IMAGES_OF_TEXT_CRITERION]: 0,
  // 2.4.9 (Link Purpose, Link Only) is Level AAA: whether a link reads clearly
  // ON ITS OWN is an editorial judgement the deterministic floor cannot fully
  // re-verify (it can only catch still-generic / slug-echo text). Force T = 0 so
  // EVERY admitted proposal escalates to a human reviewer — the queue, not the
  // floor, is the authority, exactly as for 1.4.5.
  [LINK_PURPOSE_LINK_ONLY_CRITERION]: 0,
};

/** The admission threshold T for a criterion (its override, else the report default). */
function thresholdFor(criterion: string, base: number): number {
  return QUEUE_THRESHOLD_OVERRIDES[criterion] ?? base;
}

/**
 * Strictly validate one proposal (A9), routed by its (optional) `criterion`.
 * Absent `criterion` ⇒ 1.1.1 alt text (back-compat with pre-2.4.4 reports). A
 * proposal whose criterion is unknown, or whose criterion-specific fields are
 * malformed/missing, is dropped. Returns the typed proposal, or null.
 */
function parseProposal(v: unknown): SemanticProposal | null {
  if (!isObject(v)) return null;
  const criterion = typeof v.criterion === 'string' && v.criterion ? v.criterion : ALT_TEXT_CRITERION;
  // Fields common to every semantic proposal.
  if (typeof v.path !== 'string' || !v.path) return null;
  if (typeof v.locator !== 'string' || !v.locator) return null;
  if (typeof v.confidence !== 'number') return null;
  if (typeof v.rationale !== 'string') return null;
  if (typeof v.context !== 'string') return null;
  const diff = typeof v.diff === 'string' ? v.diff : null;

  if (criterion === LINK_PURPOSE_CRITERION || criterion === LINK_PURPOSE_LINK_ONLY_CRITERION) {
    // 2.4.4 (in context) and 2.4.9 (link only) share the identical proposal shape;
    // they differ only in criterion id and the veto floor the dispatcher selects.
    if (typeof v.linkText !== 'string') return null;
    if (!(v.href === null || typeof v.href === 'string')) return null;
    return {
      criterion,
      path: v.path,
      locator: v.locator,
      linkText: v.linkText,
      confidence: v.confidence,
      rationale: v.rationale,
      context: v.context,
      href: v.href as string | null,
      diff,
    };
  }

  if (criterion === SENSORY_CHARACTERISTICS_CRITERION) {
    if (typeof v.instructionText !== 'string') return null;
    if (typeof v.original !== 'string') return null;
    return {
      criterion,
      path: v.path,
      locator: v.locator,
      instructionText: v.instructionText,
      original: v.original,
      confidence: v.confidence,
      rationale: v.rationale,
      context: v.context,
      diff,
    };
  }

  if (criterion === DESCRIPTIVE_TEXT_CRITERION) {
    if (typeof v.descriptiveText !== 'string') return null;
    if (typeof v.original !== 'string') return null;
    return {
      criterion,
      path: v.path,
      locator: v.locator,
      descriptiveText: v.descriptiveText,
      original: v.original,
      confidence: v.confidence,
      rationale: v.rationale,
      context: v.context,
      diff,
    };
  }

  if (criterion === ERROR_SUGGESTION_CRITERION) {
    if (typeof v.suggestionText !== 'string') return null;
    if (typeof v.original !== 'string') return null;
    return {
      criterion,
      path: v.path,
      locator: v.locator,
      suggestionText: v.suggestionText,
      original: v.original,
      confidence: v.confidence,
      rationale: v.rationale,
      context: v.context,
      diff,
    };
  }

  if (criterion === IMAGES_OF_TEXT_CRITERION) {
    if (typeof v.isTextImage !== 'boolean') return null;
    if (typeof v.text !== 'string') return null;
    if (!(v.filename === null || typeof v.filename === 'string')) return null;
    return {
      criterion,
      path: v.path,
      locator: v.locator,
      isTextImage: v.isTextImage,
      text: v.text,
      confidence: v.confidence,
      rationale: v.rationale,
      context: v.context,
      filename: v.filename as string | null,
      diff,
    };
  }

  if (criterion === ALT_TEXT_CRITERION) {
    if (typeof v.altText !== 'string') return null;
    if (!(v.filename === null || typeof v.filename === 'string')) return null;
    return {
      // Preserve the historical absence of an explicit `criterion` on alt-text
      // proposals so legacy reports round-trip byte-identically; the gate reads it
      // via semanticCriterionOf (⇒ 1.1.1) either way.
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

  return null; // unknown criterion: cannot type a veto floor for it
}

/** The parsed report envelope. */
export interface SemanticProposalReport {
  schema: string;
  /** Producing agent + version, e.g. `alt-text-agent` / `1`. */
  agent: string | null;
  agentVersion: string | null;
  proposals: SemanticProposal[];
}

/**
 * Parse + validate the proposal report embedded in the check-run output. Returns
 * null (never throws) for absent/non-JSON/wrong-schema text; proposals that fail
 * shape validation are dropped individually so one forged proposal can't poison
 * the rest.
 */
export function parseSemanticReport(text: string | null | undefined): SemanticProposalReport | null {
  if (!text) return null;
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isObject(raw) || raw.schema !== SEMANTIC_PROPOSAL_SCHEMA) return null;
  const proposalsRaw = Array.isArray(raw.proposals) ? raw.proposals : [];
  const proposals: SemanticProposal[] = [];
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

/** The human-facing view of one gated proposal, for the approval queue. */
export interface SemanticProposalDraft {
  subjectKey: string;
  criterion: string;
  path: string;
  locator: string;
  /**
   * The proposed accessible value — alt text for 1.1.1, link text for 2.4.4. The
   * field name is historical (alt text was the first criterion); it is the generic
   * "proposed value" the reviewer approves. Kept as `altText` so the approval-queue
   * store/UI need no schema change.
   */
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

/** The `agent-rationale` evidence blob for one proposal (criterion-shaped). */
function evidenceBlob(proposal: SemanticProposal): Record<string, unknown> {
  const base = {
    rationale: proposal.rationale,
    selfReportedConfidence: proposal.confidence,
    diff: proposal.diff ?? null,
  };
  if ('linkText' in proposal) {
    return { linkText: proposal.linkText, href: proposal.href, ...base };
  }
  if ('instructionText' in proposal) {
    return { instructionText: proposal.instructionText, original: proposal.original, ...base };
  }
  if ('descriptiveText' in proposal) {
    return { descriptiveText: proposal.descriptiveText, original: proposal.original, ...base };
  }
  if ('suggestionText' in proposal) {
    return { suggestionText: proposal.suggestionText, original: proposal.original, ...base };
  }
  if ('isTextImage' in proposal) {
    return { text: proposal.text, isTextImage: proposal.isTextImage, filename: proposal.filename, ...base };
  }
  // Alt text — keep the exact historical key order/shape for byte-identical claims.
  return { altText: proposal.altText, ...base };
}

/**
 * Derive claim drafts + their human-facing proposals from a validated report.
 * `repoId` is the TRUSTED webhook repo id (never the report); `assertedAt` is the
 * check-run completion time so a redelivered report produces byte-identical claims.
 *
 * Per proposal the backend re-runs the criterion's veto floor and gates the
 * confidence. A vetoed or zero-belief proposal produces NO claim — the agent
 * declines and the scanner's deterministic `fail` stands (honest "found, not
 * guessed"). A proposal the agent positively believes resolves its criterion
 * becomes a `semantic` `pass` claim at the gated confidence (< 1), never warranted
 * until a human supersedes it. The `queued` flag marks whether it clears the
 * admission threshold T (>= T → shown in the approval queue; below T → claimed but
 * flagged, not queued).
 */
export function deriveSemantic(
  report: SemanticProposalReport,
  repoId: number,
  assertedAt: string,
  threshold: number = SEMANTIC_QUEUE_THRESHOLD,
): SemanticDerivation[] {
  const assertedBy =
    report.agent && report.agentVersion ? `${report.agent}/${report.agentVersion}` : 'alt-text-agent';
  const out: SemanticDerivation[] = [];
  // A single node (path+locator → subjectKey) can hold exactly ONE claim per
  // criterion. An untrusted report (A9) may carry two proposals for the same
  // (node, criterion); a second would mint a duplicate subject that collapses
  // claim→proposal correlation in the ingest Map (check-run.ts) and self-supersedes
  // in the chain (ledger.ts). Drop the later duplicate INDIVIDUALLY (first-wins),
  // like parseProposal drops malformed ones. Tracked only among CLAIM-PRODUCING
  // proposals (after the veto `continue`), so a valid proposal for a node whose
  // earlier proposal was vetoed to 0 is never lost. Scoped by (subject, criterion)
  // so an alt-text and a link claim on the same node never collide.
  const seen = new Set<string>();

  for (const proposal of report.proposals) {
    const criterion = semanticCriterionOf(proposal);
    const level = levelOf(criterion);
    if (!level) continue; // criterion not in the 2.2 catalog: can't type a claim

    const veto = semanticVeto(proposal);
    const confidence = gatedConfidence(proposal.confidence, veto);
    // No positive belief after the veto floor → decline; the deterministic
    // violation stands, flagged not guessed.
    if (confidence <= 0) continue;

    const subjectKey = componentSubjectKey(repoId, proposal.path, proposal.locator);
    const dedupKey = `${subjectKey}\u0000${criterion}`;
    if (seen.has(dedupKey)) continue; // duplicate (node, criterion) in one report: first-wins
    seen.add(dedupKey);

    const value = semanticValue(proposal);
    out.push({
      draft: {
        body: {
          subjectKind: 'component',
          subjectKey,
          criterion,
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
          blob: evidenceBlob(proposal),
        },
      },
      proposal: {
        subjectKey,
        criterion,
        path: proposal.path,
        locator: proposal.locator,
        altText: value,
        rationale: proposal.rationale,
        confidence,
        selfReportedConfidence: proposal.confidence,
        diff: proposal.diff ?? null,
        model: assertedBy,
        queued: confidence >= thresholdFor(criterion, threshold),
      },
    });
  }

  return out;
}

/** All veto reasons, for a dense zero-filled telemetry histogram (every criterion). */
const VETO_REASONS: readonly VetoReason[] = [
  'empty-context',
  'degenerate-output',
  'low-signal',
  'filename-only',
  'href-only',
  'sensory-only',
  'not-text-image',
];

/**
 * Observability over one proposal report: how often the veto floor fired and on
 * what, and how far the model's UNTRUSTED self-reported confidence drifted above
 * the backend-gated value. Feeds the override-rate calibration signal and surfaces
 * miscalibration without trusting the model's own number.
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
   * already claimed the same (node, criterion). The number of claims actually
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
 * SAME per-criterion veto + `gatedConfidence` the backend gate ({@link deriveSemantic})
 * uses, so the numbers can never diverge from what was actually claimed. Does not
 * read or write the ledger; the caller decides where to emit it.
 */
export function semanticTelemetry(
  report: SemanticProposalReport,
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
  // (subject, criterion) keys of admitted proposals, to count the node collisions
  // deriveSemantic drops. Reuse componentSubjectKey (fixed repoId) + criterion so
  // this key can NEVER drift from the real dedup key (A9).
  const seen = new Set<string>();

  for (const proposal of report.proposals) {
    const criterion = semanticCriterionOf(proposal);
    const veto = semanticVeto(proposal);
    const confidence = gatedConfidence(proposal.confidence, veto);
    if (veto.vetoed && veto.reason) {
      vetoed += 1;
      vetoReasons[veto.reason] += 1;
    } else if (confidence > 0) {
      admitted += 1;
      const node = `${componentSubjectKey(0, proposal.path, proposal.locator)}\u0000${criterion}`;
      if (seen.has(node)) duplicateSubjects += 1;
      else {
        seen.add(node);
        if (confidence >= thresholdFor(criterion, threshold)) queued += 1;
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
 * The claim drafts alone (back-compat with the producer wiring). A thin view over
 * {@link deriveSemantic}.
 */
export function semanticDerive(
  report: SemanticProposalReport,
  repoId: number,
  assertedAt: string,
): ClaimDraft[] {
  return deriveSemantic(report, repoId, assertedAt).map(d => d.draft);
}
