// The headings-and-labels PROPOSAL generator (the Action side of "Action
// generates, app gates") for WCAG 2.4.6. The structural twin of
// `sensory-characteristics-proposal.ts`: it NEVER writes source — it produces a
// confidence-scored descriptive heading/label per flagged candidate for a human to
// approve. It ships FACTS (the proposal + the original text + context the backend
// needs to re-judge), never a verdict — the backend re-applies the deterministic
// veto floor and signs the `semantic` claim.
//
// Expressed as a `ProducerTool` over the shared semantic loop (semantic-loop.ts);
// the loop owns the WCAG filter, source read, and flag-never-guess try/catch, and
// this file supplies the text extraction, empty-text skip rule, and proposal
// assembly.
import type { A11yViolation } from '@a11y-fixer/core';
import { stripTags } from '@a11y-fixer/core';
import {
  DESCRIPTIVE_TEXT_CRITERION,
  type DescriptiveTextProposal,
  type DescriptiveTextProposalDraft,
} from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';
import {
  defineProducerTool,
  generateSemanticProposals,
  type PreparedCandidate,
  type ProposalDeps,
} from './semantic-loop.js';

export type { ProposalDeps as DescriptiveTextProposalDeps };

/** Build the display diff for a proposed heading/label rewrite (NOT applied to disk). */
function buildDiff(markup: string, original: string, rewritten: string): string {
  const after = original ? markup.replace(original, rewritten) : markup;
  return `- ${markup}\n+ ${after}`;
}

interface DescriptivePrepared extends PreparedCandidate {
  /** The original (vague) heading/label text, for the "still vague" veto + display diff. */
  original: string;
}

/**
 * The headings-and-labels (WCAG 2.4.6) producer tool. A node whose stripped text
 * is empty is skipped (nothing to reword — a MISSING name is 1.3.1's job, not
 * this one). The model's `confidence` is UNTRUSTED; the backend re-gates it with
 * the shared veto floor.
 */
export const descriptiveTextProducerTool = defineProducerTool({
  criterion: DESCRIPTIVE_TEXT_CRITERION,
  provider: (ai: AIProvider) => ai.proposeDescriptiveText?.bind(ai),
  prepare: (markup, node, source): DescriptivePrepared | null => {
    const original = stripTags(markup).trim();
    if (!original) return null;
    const context = [
      source?.context
        ? `Heading/label line: ${source.line}\nSurrounding code:\n${source.context}`
        : `Heading/label element: ${node.html}`,
      `Current heading/label: ${original}`,
    ]
      .filter(Boolean)
      .join('\n');
    return { context, original };
  },
  assemble: (node, markup, draft: DescriptiveTextProposalDraft, prep): DescriptiveTextProposal => ({
    criterion: DESCRIPTIVE_TEXT_CRITERION,
    path: node.sourceFile!,
    locator: `line:${node.sourceLine!}`,
    descriptiveText: draft.descriptiveText,
    original: prep.original,
    confidence: draft.confidence,
    rationale: draft.rationale,
    context: prep.context,
    diff: buildDiff(markup, prep.original, draft.descriptiveText),
  }),
});

/**
 * Generate headings-and-labels proposals for every 2.4.6 candidate with a known
 * source location. Back-compat single-criterion wrapper over the semantic loop;
 * returns `[]` when the provider is unavailable or lacks the structured path.
 */
export async function generateDescriptiveTextProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  deps: ProposalDeps = {},
): Promise<DescriptiveTextProposal[]> {
  const grouped = await generateSemanticProposals(violations, aiProvider, [descriptiveTextProducerTool], deps);
  return (grouped.get(DESCRIPTIVE_TEXT_CRITERION) ?? []) as DescriptiveTextProposal[];
}
