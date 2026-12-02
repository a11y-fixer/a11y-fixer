// AI PDF remediators: apply vetted figure alt text (1.1.1) and link names
// (2.4.4) into a tagged PDF. They compose the PDF proposal generators with the
// shared deterministic veto floor — a proposal is written ONLY when it survives
// the veto AND clears the queue-admission threshold, so a confidently-wrong
// model cannot talk its way past "it had nothing to go on". Everything else is
// honestly human-flagged. These implement core's `PdfRemediator` interface, so
// the CLI/registry treats them like any other PDF remediator.
import type { A11yViolation, FixResult } from '@a11y-fixer/core';
import {
  findStructElementByPath,
  setStructAlt,
  type PdfRemediator,
  type PdfEditSession,
} from '@a11y-fixer/core/pdf';
import {
  altTextVeto,
  linkNameVeto,
  gatedConfidence,
  semanticValue,
  SEMANTIC_QUEUE_THRESHOLD,
  type AltTextProposal,
  type LinkNameProposal,
} from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';
import {
  generatePdfAltTextProposals,
  generatePdfLinkNameProposals,
  type PdfProposalOptions,
} from './proposals.js';

type Proposal = AltTextProposal | LinkNameProposal;

/** Veto + gate a proposal; `true` when it may be written to the PDF. */
function survives(p: Proposal): boolean {
  const veto =
    'linkText' in p
      ? linkNameVeto({ linkText: p.linkText, context: p.context, href: p.href })
      : altTextVeto({ altText: p.altText, context: p.context, filename: p.filename });
  return gatedConfidence(p.confidence, veto) >= SEMANTIC_QUEUE_THRESHOLD;
}

/** Apply surviving proposals into the session, returning per-criterion counts. */
function applyProposals(
  proposals: Proposal[],
  session: PdfEditSession,
): { applied: number; flagged: number } {
  let applied = 0;
  let flagged = 0;
  for (const p of proposals) {
    const el = findStructElementByPath(session.document, p.locator);
    if (el && survives(p)) {
      setStructAlt(el, semanticValue(p));
      applied += 1;
    } else {
      flagged += 1;
    }
  }
  return { applied, flagged };
}

function summary(
  wcagId: string,
  kind: string,
  applied: number,
  flagged: number,
  generated: boolean,
): FixResult {
  if (!generated) {
    return {
      wcagId,
      bucket: 'human-flagged',
      applied: false,
      description: `No AI provider available to propose ${kind} names`,
      before: '',
      humanNote: `${kind} accessible names need an AI provider or manual review`,
    };
  }
  const total = applied + flagged;
  return {
    wcagId,
    bucket: applied > 0 ? 'ai-assisted' : 'human-flagged',
    applied: applied > 0,
    description: `Added ${kind} accessible names to ${applied} of ${total} element(s)`,
    before: `${total} ${kind}(s) without an accessible name`,
    after: applied > 0 ? `${applied} ${kind}(s) given a vetted accessible name` : undefined,
    humanNote:
      flagged > 0 ? `${flagged} ${kind}(s) still need human review (vetoed or low confidence)` : undefined,
  };
}

/** WCAG 1.1.1: propose + apply alt text for unnamed figures in a tagged PDF. */
export class PdfFigureAltRemediator implements PdfRemediator {
  readonly wcagId = '1.1.1';
  constructor(
    private readonly provider: AIProvider,
    private readonly opts: PdfProposalOptions = {},
  ) {}

  canFix(violation: A11yViolation): boolean {
    return violation.wcagId === this.wcagId;
  }

  async fix(violation: A11yViolation, session: PdfEditSession): Promise<FixResult> {
    const proposals = await generatePdfAltTextProposals(
      [violation],
      this.provider,
      session,
      this.opts,
    );
    const generated = this.provider.available() && Boolean(this.provider.proposeAltText);
    const { applied, flagged } = applyProposals(proposals, session);
    // Nodes with no proposal at all (provider returned nothing for them) still
    // count as needing review.
    const unproposed = violation.nodes.length - proposals.length;
    return summary(this.wcagId, 'figure', applied, flagged + unproposed, generated);
  }
}

/** WCAG 2.4.4: propose + apply accessible names for unnamed links in a tagged PDF. */
export class PdfLinkNameRemediator implements PdfRemediator {
  readonly wcagId = '2.4.4';
  constructor(
    private readonly provider: AIProvider,
    private readonly opts: PdfProposalOptions = {},
  ) {}

  canFix(violation: A11yViolation): boolean {
    return violation.wcagId === this.wcagId;
  }

  async fix(violation: A11yViolation, session: PdfEditSession): Promise<FixResult> {
    const proposals = await generatePdfLinkNameProposals(
      [violation],
      this.provider,
      session,
      this.opts,
    );
    const generated = this.provider.available() && Boolean(this.provider.proposeLinkName);
    const { applied, flagged } = applyProposals(proposals, session);
    const unproposed = violation.nodes.length - proposals.length;
    return summary(this.wcagId, 'link', applied, flagged + unproposed, generated);
  }
}
