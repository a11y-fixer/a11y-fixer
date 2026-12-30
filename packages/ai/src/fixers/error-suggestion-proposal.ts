// The error-suggestion PROPOSAL generator (the Action side of "Action generates,
// app gates") for WCAG 3.3.3. The structural twin of `descriptive-text-proposal.ts`:
// it NEVER writes source — it produces a confidence-scored corrective error message
// per flagged candidate for a human to approve. It ships FACTS (the proposal + the
// original text + context the backend needs to re-judge), never a verdict — the
// backend re-applies the deterministic veto floor and signs the `semantic` claim.
//
// Expressed as a `ProducerTool` over the shared semantic loop (semantic-loop.ts);
// the loop owns the WCAG filter, source read, and flag-never-guess try/catch, and
// this file supplies the text extraction, empty-text skip rule, and proposal
// assembly.
import type { A11yViolation } from '@a11y-fixer/core';
import { stripTags } from '@a11y-fixer/core';
import {
  ERROR_SUGGESTION_CRITERION,
  type ErrorSuggestionProposal,
  type ErrorSuggestionProposalDraft,
} from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';
import {
  defineProducerTool,
  generateSemanticProposals,
  type PreparedCandidate,
  type ProposalDeps,
} from './semantic-loop.js';

export type { ProposalDeps as ErrorSuggestionProposalDeps };

/** Build the display diff for a proposed error-message rewrite (NOT applied to disk). */
function buildDiff(markup: string, original: string, rewritten: string): string {
  const after = original ? markup.replace(original, rewritten) : markup;
  return `- ${markup}\n+ ${after}`;
}

interface ErrorSuggestionPrepared extends PreparedCandidate {
  /** The original (suggestion-less) error text, for the "still no suggestion" veto + display diff. */
  original: string;
}

/**
 * The error-suggestion (WCAG 3.3.3) producer tool. A node whose stripped text is
 * empty is skipped (nothing to improve — whether an error is SURFACED at all is
 * 3.3.1's runtime concern, not this one). The model's `confidence` is UNTRUSTED;
 * the backend re-gates it with the shared veto floor.
 */
export const errorSuggestionProducerTool = defineProducerTool({
  criterion: ERROR_SUGGESTION_CRITERION,
  provider: (ai: AIProvider) => ai.proposeErrorSuggestion?.bind(ai),
  prepare: (markup, node, source): ErrorSuggestionPrepared | null => {
    const original = stripTags(markup).trim();
    if (!original) return null;
    const context = [
      source?.context
        ? `Error-message line: ${source.line}\nSurrounding code:\n${source.context}`
        : `Error-message element: ${node.html}`,
      `Current error message: ${original}`,
    ]
      .filter(Boolean)
      .join('\n');
    return { context, original };
  },
  assemble: (node, markup, draft: ErrorSuggestionProposalDraft, prep): ErrorSuggestionProposal => ({
    criterion: ERROR_SUGGESTION_CRITERION,
    path: node.sourceFile!,
    locator: `line:${node.sourceLine!}`,
    suggestionText: draft.suggestionText,
    original: prep.original,
    confidence: draft.confidence,
    rationale: draft.rationale,
    context: prep.context,
    diff: buildDiff(markup, prep.original, draft.suggestionText),
  }),
});

/**
 * Generate error-suggestion proposals for every 3.3.3 candidate with a known
 * source location. Back-compat single-criterion wrapper over the semantic loop;
 * returns `[]` when the provider is unavailable or lacks the structured path.
 */
export async function generateErrorSuggestionProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  deps: ProposalDeps = {},
): Promise<ErrorSuggestionProposal[]> {
  const grouped = await generateSemanticProposals(violations, aiProvider, [errorSuggestionProducerTool], deps);
  return (grouped.get(ERROR_SUGGESTION_CRITERION) ?? []) as ErrorSuggestionProposal[];
}
