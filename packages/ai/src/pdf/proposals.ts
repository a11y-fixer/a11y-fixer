// PDF semantic PROPOSAL generators — the PDF-path analogue of
// `alt-text-proposal.ts` / `link-name-proposal.ts`. They thread tagged-PDF
// figures (1.1.1) and links (2.4.4) through the SAME producer → veto → ledger
// path as the web flow: an AI model proposes a value with an UNTRUSTED
// self-reported confidence; the shared deterministic veto floor and the backend
// gate decide the authoritative value. These NEVER write to the PDF — they
// produce proposals; `remediators.ts` applies the survivors and the app's
// `pdf-derive.ts` signs them. See docs/conformance/phase-3-agent-plan.md.
import type { A11yViolation } from '@a11y-fixer/core';
import {
  findStructElementByPath,
  resolveLinkHref,
  stringValue,
  type PdfEditSession,
} from '@a11y-fixer/core/pdf';
import {
  ALT_TEXT_CRITERION,
  LINK_PURPOSE_CRITERION,
  type AltTextProposal,
  type LinkNameProposal,
} from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';

export interface PdfProposalOptions {
  /**
   * The ledger subject path for the PDF (e.g. its repo-relative path). Defaults
   * to the session's source filename. Carried as `proposal.path`; the figure/link
   * `structPath` is the per-node `locator`.
   */
  subjectPath?: string;
}

/** Context lines every proposal shares: what document and where in it. */
function baseContext(session: PdfEditSession, structPath: string): string[] {
  const lines = [`PDF structure element: ${structPath}`];
  const title = session.document.getTitle();
  if (title && title.trim()) lines.push(`Document title: ${title.trim()}`);
  if (session.meta.sourceName) lines.push(`Source file: ${session.meta.sourceName}`);
  return lines;
}

/**
 * Generate alt-text proposals (1.1.1) for every missing-alt figure node in the
 * given violations. Returns `[]` when the provider can't propose. Pulls any
 * existing `/E` (expansion) text as extra context; the filename is carried for
 * the shared filename-only veto. The confidence is the model's UNTRUSTED
 * self-report.
 */
export async function generatePdfAltTextProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  session: PdfEditSession,
  opts: PdfProposalOptions = {},
): Promise<AltTextProposal[]> {
  if (!aiProvider.available() || !aiProvider.proposeAltText) return [];
  const subjectPath = opts.subjectPath ?? session.meta.sourceName ?? 'document';
  const filename = session.meta.sourceName ?? null;
  const out: AltTextProposal[] = [];

  for (const v of violations) {
    if (v.wcagId !== ALT_TEXT_CRITERION) continue;
    for (const node of v.nodes) {
      const structPath = node.pdfRef?.structPath;
      if (!structPath) continue;
      const el = findStructElementByPath(session.document, structPath);
      if (!el) continue;

      const lines = baseContext(session, structPath);
      const expansion = stringValue(el.dict, 'E');
      if (expansion?.trim()) lines.push(`Expansion text: ${expansion.trim()}`);
      const context = lines.join('\n');

      let draft;
      try {
        draft = await aiProvider.proposeAltText(context);
      } catch {
        continue; // provider error → no proposal (flag, never guess)
      }
      out.push({
        path: subjectPath,
        locator: structPath,
        altText: draft.altText,
        confidence: draft.confidence,
        rationale: draft.rationale,
        context,
        filename,
        diff: null,
      });
    }
  }
  return out;
}

/**
 * Generate link-purpose proposals (2.4.4) for every unnamed link node. Resolves
 * the link's destination URI (for the href-only veto and model context) on a
 * best-effort basis. Returns `[]` when the provider can't propose.
 */
export async function generatePdfLinkNameProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  session: PdfEditSession,
  opts: PdfProposalOptions = {},
): Promise<LinkNameProposal[]> {
  if (!aiProvider.available() || !aiProvider.proposeLinkName) return [];
  const subjectPath = opts.subjectPath ?? session.meta.sourceName ?? 'document';
  const out: LinkNameProposal[] = [];

  for (const v of violations) {
    if (v.wcagId !== LINK_PURPOSE_CRITERION) continue;
    for (const node of v.nodes) {
      const structPath = node.pdfRef?.structPath;
      if (!structPath) continue;
      const el = findStructElementByPath(session.document, structPath);
      if (!el) continue;

      const href = resolveLinkHref(session.document, el);
      const lines = baseContext(session, structPath);
      if (href) lines.push(`Link destination: ${href}`);
      const context = lines.join('\n');

      let draft;
      try {
        draft = await aiProvider.proposeLinkName(context);
      } catch {
        continue;
      }
      out.push({
        criterion: LINK_PURPOSE_CRITERION,
        path: subjectPath,
        locator: structPath,
        linkText: draft.linkText,
        confidence: draft.confidence,
        rationale: draft.rationale,
        context,
        href,
        diff: null,
      });
    }
  }
  return out;
}
