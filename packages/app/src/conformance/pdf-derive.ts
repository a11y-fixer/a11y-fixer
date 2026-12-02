// Turn a PDF accessibility scan (+ its AI semantic proposals) into conformance
// claim drafts — the PDF-path analog of ledger-derive.ts (deterministic web
// scan) and semantic-derive.ts (AI proposals). A PDF maps onto the existing
// subject kinds with NO schema change: the document is a `page` subject, and its
// figures/links are `component` subjects (locator = structure-tree path).
//
// Emitted claims:
//   - document-level deterministic pass/fail for the criteria the PDF detector
//     definitively evaluates (1.3.1 tagged, 2.4.2 title, 3.1.1 language). The
//     untagged `fail` is the honest "known gap" — structure/reading-order tagging
//     is not auto-remediable and is recorded, never falsely claimed as passing;
//   - component semantic `pass` claims for figure alt (1.1.1) / link purpose
//     (2.4.4) proposals that survive the backend veto floor (via deriveSemantic);
//   - component deterministic `fail` for a figure/link the scan found unnamed
//     that did NOT earn a surviving semantic pass.
// The claim/ledger/signing spine is unchanged — this is only a derive module.
import {
  pageSubjectKey,
  componentSubjectKey,
} from './claim.js';
import type { ClaimDraft } from './ledger.js';
import { levelOf } from './wcag-matrix.js';
import { SEMANTIC_PROPOSAL_SCHEMA, type SemanticProposal } from '@a11y-fixer/core/semantic';
import { deriveSemantic, type SemanticProposalReport } from './semantic-derive.js';

/** The document-level criteria the PDF detector evaluates for the whole file. */
const DOCUMENT_CRITERIA = ['1.3.1', '2.4.2', '3.1.1'] as const;

/** One PDF finding, flattened. `locator` null ⇒ document-level; else a struct path. */
export interface PdfDerivableFinding {
  ruleId: string;
  wcagId: string;
  impact: string;
  /** Structure-tree path for a component (figure/link) finding, or null for the document. */
  locator: string | null;
}

export interface PdfDerivableScan {
  repoId: number;
  /** Repo-relative PDF path — the `page` subject identity. */
  path: string;
  /** RFC3339 UTC scan completion time, for idempotent claim ids. */
  assertedAt: string;
  /** True when the document is tagged (so figure/link criteria were evaluable). */
  tagged: boolean;
  findings: PdfDerivableFinding[];
  /** AI semantic proposals for figures/links (alt/link), or []. */
  proposals?: SemanticProposal[];
  /** Producer id for the deterministic claims. */
  assertedBy?: string;
}

/** Wrap PDF semantic proposals in the report envelope deriveSemantic expects. */
export function toSemanticReport(proposals: SemanticProposal[]): SemanticProposalReport {
  return {
    schema: SEMANTIC_PROPOSAL_SCHEMA,
    agent: 'pdf-semantic-agent',
    agentVersion: '1',
    proposals,
  };
}

export function derivePdfClaims(scan: PdfDerivableScan): ClaimDraft[] {
  const { repoId, path, assertedAt, tagged } = scan;
  const assertedBy = scan.assertedBy ?? 'pdf-detector@pdf-lib/1';
  const drafts: ClaimDraft[] = [];

  const docFailed = new Set(
    scan.findings.filter(f => f.locator === null).map(f => f.wcagId),
  );

  // Document-level deterministic claims: pass unless a finding fails the criterion.
  for (const criterion of DOCUMENT_CRITERIA) {
    const level = levelOf(criterion);
    if (!level) continue;
    const failed = docFailed.has(criterion);
    drafts.push({
      body: {
        subjectKind: 'page',
        subjectKey: pageSubjectKey(repoId, path),
        criterion,
        wcagVersion: '2.2',
        level,
        state: failed ? 'fail' : 'pass',
        method: 'deterministic',
        confidence: 1,
        assertedBy,
        assertedAt,
      },
      evidence: {
        type: 'pdf-scan',
        producerVersion: assertedBy,
        blob: { path, tagged, result: failed ? 'violation' : 'no-violation' },
      },
    });
  }

  // Component semantic passes (figures/links that earned a vetted name).
  const semantic = deriveSemantic(toSemanticReport(scan.proposals ?? []), repoId, assertedAt);
  const remediated = new Set(semantic.map(d => `${d.draft.body.subjectKey}\u0000${d.draft.body.criterion}`));
  for (const d of semantic) drafts.push(d.draft);

  // Component deterministic fails for figure/link findings NOT remediated above.
  for (const f of scan.findings) {
    if (f.locator === null) continue;
    const level = levelOf(f.wcagId);
    if (!level) continue;
    const subjectKey = componentSubjectKey(repoId, path, f.locator);
    if (remediated.has(`${subjectKey}\u0000${f.wcagId}`)) continue;
    drafts.push({
      body: {
        subjectKind: 'component',
        subjectKey,
        criterion: f.wcagId,
        wcagVersion: '2.2',
        level,
        state: 'fail',
        method: 'deterministic',
        confidence: 1,
        assertedBy,
        assertedAt,
      },
      evidence: {
        type: 'pdf-scan',
        producerVersion: assertedBy,
        blob: { path, locator: f.locator, ruleId: f.ruleId, impact: f.impact },
      },
    });
  }

  return drafts;
}
