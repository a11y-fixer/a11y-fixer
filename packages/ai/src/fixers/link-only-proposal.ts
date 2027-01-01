// The Phase 3 link-purpose (LINK ONLY) PROPOSAL generator (the Action side of
// "Action generates, app gates") for WCAG 2.4.9 (Level AAA). The structural twin
// of `link-name-proposal.ts` (2.4.4): it NEVER writes link text to source — it
// produces a confidence-scored proposal per generic/empty link for a human to
// approve. The only difference from 2.4.4 is intent: the proposed text must
// convey the link's purpose FROM THE TEXT ALONE (the backend veto floor drops the
// empty-context step accordingly). It ships FACTS (the proposal + the context/href
// the backend needs to re-judge), never a verdict.
//
// Expressed as a `ProducerTool` over the shared semantic loop (semantic-loop.ts);
// the loop owns the WCAG filter, source read, and flag-never-guess try/catch, and
// this file supplies the link-specific text extraction, generic-text skip rule,
// href derivation, and proposal assembly. Dispatches on the 2.4.9 candidate
// violations emitted by core's opt-in `scanLinkPurposeLinkOnly` detector. See
// docs/conformance/phase-3-next-semantic-criterion.md.
import type { A11yViolation } from '@a11y-fixer/core';
import { GENERIC_LINK_PATTERNS } from '@a11y-fixer/core';
import {
  LINK_PURPOSE_LINK_ONLY_CRITERION,
  type LinkOnlyProposal,
  type LinkOnlyProposalDraft,
} from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';
import {
  defineProducerTool,
  generateSemanticProposals,
  type PreparedCandidate,
  type ProposalDeps,
} from './semantic-loop.js';

export type { ProposalDeps as LinkOnlyProposalDeps };

/**
 * Extract the link's visible text, handling BOTH HTML (`<a …>text</a>`) and
 * Markdown (`[text](url)`) syntax. Uses indexOf rather than a scanning regex to
 * stay ReDoS-safe on untrusted file input (mirrors `link-name-proposal.ts`).
 */
function extractLinkText(markup: string): string {
  const gt = markup.indexOf('>');
  const lt = gt === -1 ? -1 : markup.indexOf('<', gt + 1);
  if (gt !== -1 && lt > gt + 1) return markup.slice(gt + 1, lt).trim();
  const lb = markup.indexOf('[');
  const rb = lb === -1 ? -1 : markup.indexOf(']', lb + 1);
  if (lb !== -1 && rb > lb + 1 && markup[rb + 1] === '(') return markup.slice(lb + 1, rb).trim();
  return '';
}

/** Extract the link's href from HTML (`href="…"`) or Markdown (`](url)`) markup. */
function extractHref(markup: string): string | null {
  const html = markup.match(/href=["']([^"']+)["']/);
  if (html) return html[1];
  const md = markup.match(/\]\(([^)\s]+)/);
  return md?.[1] ?? null;
}

/** Build the display diff for a proposed link-text rewrite (NOT applied to disk). */
function buildLinkDiff(markup: string, currentText: string, linkText: string): string {
  const after = currentText ? markup.replace(currentText, linkText) : markup;
  return `- ${markup}\n+ ${after}`;
}

interface LinkOnlyPrepared extends PreparedCandidate {
  href: string | null;
  currentText: string;
}

/**
 * The link-purpose (link only, WCAG 2.4.9) producer tool. A link whose current
 * text is NOT generic is skipped (nothing to propose). The model's `confidence`
 * is UNTRUSTED; the backend re-gates it (dropping the empty-context veto step).
 */
export const linkOnlyProducerTool = defineProducerTool({
  criterion: LINK_PURPOSE_LINK_ONLY_CRITERION,
  provider: (ai: AIProvider) => ai.proposeLinkOnly?.bind(ai),
  prepare: (markup, node, source): LinkOnlyPrepared | null => {
    const currentText = extractLinkText(markup);
    // Only generic/empty link text is safe to rewrite; a non-generic current text
    // is flagged for manual review elsewhere, never auto-proposed.
    if (currentText && !GENERIC_LINK_PATTERNS.test(currentText)) return null;

    const href = extractHref(markup);
    const baseContext = source?.context
      ? `Link element: ${source.line}\nSurrounding code:\n${source.context}`
      : `Link element: ${node.html}`;
    const context = [
      baseContext,
      `Current link text: ${currentText || '(empty)'}`,
      href ? `Link href: ${href}` : null,
    ]
      .filter(Boolean)
      .join('\n');
    return { context, href, currentText };
  },
  assemble: (node, markup, draft: LinkOnlyProposalDraft, prep): LinkOnlyProposal => ({
    criterion: LINK_PURPOSE_LINK_ONLY_CRITERION,
    path: node.sourceFile!,
    locator: `line:${node.sourceLine!}`,
    linkText: draft.linkText,
    confidence: draft.confidence,
    rationale: draft.rationale,
    context: prep.context,
    href: prep.href,
    diff: buildLinkDiff(markup, prep.currentText, draft.linkText),
  }),
});

/**
 * Generate link-purpose (link only, 2.4.9) proposals for every generic/empty-text
 * link with a known source location. Back-compat single-criterion wrapper over the
 * semantic loop; returns `[]` when the provider is unavailable or lacks the
 * structured path.
 */
export async function generateLinkOnlyProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  deps: ProposalDeps = {},
): Promise<LinkOnlyProposal[]> {
  const grouped = await generateSemanticProposals(violations, aiProvider, [linkOnlyProducerTool], deps);
  return (grouped.get(LINK_PURPOSE_LINK_ONLY_CRITERION) ?? []) as LinkOnlyProposal[];
}
