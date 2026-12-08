// The Phase 3 link-purpose PROPOSAL generator (the Action side of "Action
// generates, app gates") for WCAG 2.4.4. The structural twin of
// `alt-text-proposal.ts`: unlike the auto-applying `LinkTextFixer`, this NEVER
// writes link text to source — it produces a confidence-scored proposal per
// generic/empty link for a human to approve. It ships FACTS (the proposal + the
// context/href the backend needs to re-judge), never a verdict — the backend
// re-applies the deterministic veto floor and signs the `semantic` claim.
//
// Expressed as a `ProducerTool` over the shared semantic loop (semantic-loop.ts);
// the loop owns the WCAG filter, source read, and flag-never-guess try/catch, and
// this file supplies the link-specific text extraction, generic-text skip rule,
// href derivation, and proposal assembly. See
// docs/conformance/phase-3-next-semantic-criterion.md.
import type { A11yViolation } from '@a11y-fixer/core';
import { GENERIC_LINK_PATTERNS } from '@a11y-fixer/core';
import {
  LINK_PURPOSE_CRITERION,
  type LinkNameProposal,
  type LinkNameProposalDraft,
} from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';
import {
  defineProducerTool,
  generateSemanticProposals,
  type PreparedCandidate,
  type ProposalDeps,
} from './semantic-loop.js';

export type { ProposalDeps as LinkProposalDeps };

/**
 * Extract the link's visible text, handling BOTH HTML (`<a …>text</a>`) and
 * Markdown (`[text](url)`) syntax. Uses indexOf rather than a scanning regex:
 * `/>([^<]+)</` backtracks quadratically (js/polynomial-redos) on a line with a
 * `>` but no later `<`, and markup is untrusted file input. Mirrors `link-text.ts`.
 */
function extractLinkText(markup: string): string {
  // HTML anchor: text between the first `>` and the next `<`.
  const gt = markup.indexOf('>');
  const lt = gt === -1 ? -1 : markup.indexOf('<', gt + 1);
  if (gt !== -1 && lt > gt + 1) return markup.slice(gt + 1, lt).trim();
  // Markdown link: `[text](url)` — the text is between `[` and a `]` immediately
  // followed by `(`. Require the `(` so a bare `[bracketed]` phrase isn't mistaken
  // for a link label.
  const lb = markup.indexOf('[');
  const rb = lb === -1 ? -1 : markup.indexOf(']', lb + 1);
  if (lb !== -1 && rb > lb + 1 && markup[rb + 1] === '(') return markup.slice(lb + 1, rb).trim();
  return '';
}

/**
 * Extract the link's href from HTML (`href="…"`) or Markdown (`](url)`) markup.
 * Both patterns are anchored on a literal prefix with a single character-class
 * quantifier — linear, ReDoS-safe on untrusted input.
 */
function extractHref(markup: string): string | null {
  const html = markup.match(/href=["']([^"']+)["']/);
  if (html) return html[1];
  // Markdown destination: up to the first whitespace (optional title) or `)`.
  const md = markup.match(/\]\(([^)\s]+)/);
  return md?.[1] ?? null;
}

/** Build the display diff for a proposed link-text rewrite (NOT applied to disk). */
function buildLinkDiff(markup: string, currentText: string, linkText: string): string {
  const after = currentText ? markup.replace(currentText, linkText) : markup;
  return `- ${markup}\n+ ${after}`;
}

interface LinkPrepared extends PreparedCandidate {
  /** The link `href`, if any — for the href-only derivation veto. */
  href: string | null;
  /** The current (generic/empty) link text, for the display diff. */
  currentText: string;
}

/**
 * The link-purpose (WCAG 2.4.4) producer tool. A link whose current text is NOT
 * generic is skipped (nothing to propose — flagged for manual review elsewhere).
 * The model's `confidence` is UNTRUSTED; the backend re-gates it.
 */
export const linkNameProducerTool = defineProducerTool({
  criterion: LINK_PURPOSE_CRITERION,
  provider: (ai: AIProvider) => ai.proposeLinkName?.bind(ai),
  prepare: (markup, node, source): LinkPrepared | null => {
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
  assemble: (node, markup, draft: LinkNameProposalDraft, prep): LinkNameProposal => ({
    criterion: LINK_PURPOSE_CRITERION,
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
 * Generate link-purpose proposals for every generic/empty-text (2.4.4) link with a
 * known source location. Back-compat single-criterion wrapper over the semantic
 * loop; returns `[]` when the provider is unavailable or lacks the structured path.
 */
export async function generateLinkNameProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  deps: ProposalDeps = {},
): Promise<LinkNameProposal[]> {
  const grouped = await generateSemanticProposals(violations, aiProvider, [linkNameProducerTool], deps);
  return (grouped.get(LINK_PURPOSE_CRITERION) ?? []) as LinkNameProposal[];
}
