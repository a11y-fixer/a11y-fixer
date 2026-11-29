// The Phase 3 approval queue service: the store-backed logic behind the
// alt-text proposal review surface. A semantic proposal is categorically below
// the warranty floor (F=1.0), so approving one does NOT edit the semantic claim —
// it mints a NEW `human` claim on the SAME (subject, criterion), which
// `writeClaims` auto-supersedes the semantic one with. Only then does the fix
// reach the warranted state. A reject records the decision; the semantic claim
// stays un-superseded (not warranted). Design: docs/conformance/phase-3-agent-plan.md.
import type { SemanticProposalRecord, Store } from '../db/store.js';
import { writeClaims, type ClaimDraft } from './ledger.js';

/** Injected clock, so callers (and tests) control time. */
export interface ApprovalDeps {
  now: () => string;
}

/** Conformance signing config; the `human` claim is only minted when present. */
export interface ApprovalSigning {
  signingKeyPem: string;
  keyId: string;
}

export class ProposalNotFoundError extends Error {
  constructor(id: string) {
    super(`semantic proposal ${id} not found`);
    this.name = 'ProposalNotFoundError';
  }
}

export class ProposalAlreadyDecidedError extends Error {
  constructor(id: string) {
    super(`semantic proposal ${id} has already been decided`);
    this.name = 'ProposalAlreadyDecidedError';
  }
}

export interface DecideParams {
  proposalId: string;
  decision: 'approved' | 'rejected';
  /** The reviewer's alt text; an edit that differs from the proposal is an override. */
  editedValue?: string | null;
  /** The signed-in reviewer (`users.id`). */
  authorId: string;
}

export interface DecideResult {
  status: 'approved' | 'rejected';
  /** The id of the `human` claim that superseded the semantic one, or null. */
  humanClaimId: string | null;
  /** True when the reviewer approved an edited value (counts as an override). */
  edited: boolean;
}

/** Build the superseding `human` claim draft for an approved proposal. */
function humanClaimDraft(
  proposal: SemanticProposalRecord,
  value: string,
  authorId: string,
  decidedAt: string,
): ClaimDraft {
  return {
    body: {
      subjectKind: 'component',
      subjectKey: proposal.subjectKey,
      criterion: proposal.criterion,
      wcagVersion: '2.2',
      level: 'A',
      state: 'pass',
      method: 'human',
      confidence: 1,
      assertedBy: `reviewer:${authorId}`,
      assertedAt: decidedAt,
    },
    evidence: {
      type: 'human-approval',
      producerVersion: `reviewer:${authorId}`,
      blob: {
        altText: value,
        // The semantic claim this human decision supersedes (audit trail; the
        // chain linkage is resolved by writeClaims from subject+criterion).
        supersedesClaimId: proposal.claimId,
        decidedBy: authorId,
      },
    },
  };
}

/**
 * Record a reviewer's decision on a queued proposal. On approve (or
 * edit-then-approve) it writes a `human` claim that supersedes the semantic one
 * (when signing is configured), carrying the edited value if the reviewer changed
 * it. On reject it records the decision only. Throws `ProposalNotFoundError` /
 * `ProposalAlreadyDecidedError` (the route maps these to 404 / 409).
 */
export async function decideProposal(
  store: Store,
  params: DecideParams,
  deps: ApprovalDeps,
  signing: ApprovalSigning | null,
): Promise<DecideResult> {
  const proposal = await store.getSemanticProposal(params.proposalId);
  if (!proposal) throw new ProposalNotFoundError(params.proposalId);
  if (proposal.status !== 'queued') throw new ProposalAlreadyDecidedError(params.proposalId);

  const decidedAt = deps.now();
  const trimmedEdit = (params.editedValue ?? '').trim();
  const edited = params.decision === 'approved' && trimmedEdit !== '' && trimmedEdit !== proposal.altText;
  const value = trimmedEdit !== '' ? trimmedEdit : proposal.altText;

  let humanClaimId: string | null = null;
  if (params.decision === 'approved' && signing) {
    const [claim] = await writeClaims({
      store,
      drafts: [humanClaimDraft(proposal, value, params.authorId, decidedAt)],
      signingKeyPem: signing.signingKeyPem,
      keyId: signing.keyId,
    });
    humanClaimId = claim.id;
  }

  await store.recordSemanticProposalDecision(params.proposalId, {
    status: params.decision,
    decidedBy: params.authorId,
    // Persist the edited value only when it is a genuine override.
    editedValue: edited ? value : null,
    decidedAt,
  });

  return { status: params.decision, humanClaimId, edited };
}

export interface OverrideRate {
  criterion: string;
  model: string;
  /** Every proposal that entered the queue for this (criterion, model). */
  queued: number;
  /** Decided proposals (approved or rejected). */
  decided: number;
  /** Rejections + edited approvals — the human-correction signal. */
  overrides: number;
  /** overrides / queued (0 when nothing is queued). */
  rate: number;
}

/**
 * The override-rate read-model: `(rejected + edited approvals) / total queued`,
 * grouped per (criterion, model/version). This is the empirical calibration
 * signal for the admission threshold T — a durably low rate is what justifies
 * loosening T (never automatically). Pure over the queue decision records.
 */
export function overrideRates(proposals: readonly SemanticProposalRecord[]): OverrideRate[] {
  const groups = new Map<string, OverrideRate>();
  for (const p of proposals) {
    const key = `${p.criterion}\u0000${p.model}`;
    let g = groups.get(key);
    if (!g) {
      g = { criterion: p.criterion, model: p.model, queued: 0, decided: 0, overrides: 0, rate: 0 };
      groups.set(key, g);
    }
    g.queued += 1;
    if (p.status !== 'queued') g.decided += 1;
    if (p.status === 'rejected' || (p.status === 'approved' && p.editedValue !== null)) {
      g.overrides += 1;
    }
  }
  for (const g of groups.values()) {
    g.rate = g.queued === 0 ? 0 : g.overrides / g.queued;
  }
  return [...groups.values()].sort((a, b) =>
    a.criterion === b.criterion ? a.model.localeCompare(b.model) : a.criterion.localeCompare(b.criterion),
  );
}
