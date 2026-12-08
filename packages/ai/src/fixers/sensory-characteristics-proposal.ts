// The Phase 3 sensory-characteristics PROPOSAL generator (the Action side of
// "Action generates, app gates") for WCAG 1.3.3. The structural twin of
// `link-name-proposal.ts`: it NEVER writes source — it produces a
// confidence-scored reworded instruction per flagged candidate for a human to
// approve. It ships FACTS (the proposal + the original instruction + context the
// backend needs to re-judge), never a verdict — the backend re-applies the
// deterministic veto floor and signs the `semantic` claim.
//
// Expressed as a `ProducerTool` over the shared semantic loop (semantic-loop.ts);
// the loop owns the WCAG filter, source read, and flag-never-guess try/catch, and
// this file supplies the instruction extraction, empty-instruction skip rule, and
// proposal assembly.
import type { A11yViolation } from '@a11y-fixer/core';
import { stripTags } from '@a11y-fixer/core';
import {
  SENSORY_CHARACTERISTICS_CRITERION,
  type SensoryInstructionProposal,
  type SensoryInstructionProposalDraft,
} from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';
import {
  defineProducerTool,
  generateSemanticProposals,
  type PreparedCandidate,
  type ProposalDeps,
} from './semantic-loop.js';

export type { ProposalDeps as SensoryProposalDeps };

/** Build the display diff for a proposed instruction rewrite (NOT applied to disk). */
function buildDiff(markup: string, original: string, rewritten: string): string {
  const after = original ? markup.replace(original, rewritten) : markup;
  return `- ${markup}\n+ ${after}`;
}

interface SensoryPrepared extends PreparedCandidate {
  /** The original instruction text, for the "still sensory" veto + display diff. */
  original: string;
}

/**
 * The sensory-characteristics (WCAG 1.3.3) producer tool. A node whose stripped
 * text is empty is skipped (nothing to reword). The model's `confidence` is
 * UNTRUSTED; the backend re-gates it with the shared veto floor.
 */
export const sensoryProducerTool = defineProducerTool({
  criterion: SENSORY_CHARACTERISTICS_CRITERION,
  provider: (ai: AIProvider) => ai.proposeSensoryInstruction?.bind(ai),
  prepare: (markup, node, source): SensoryPrepared | null => {
    const original = stripTags(markup);
    if (!original) return null;
    const context = [
      source?.context
        ? `Instruction line: ${source.line}\nSurrounding code:\n${source.context}`
        : `Instruction element: ${node.html}`,
      `Current instruction: ${original}`,
    ]
      .filter(Boolean)
      .join('\n');
    return { context, original };
  },
  assemble: (node, markup, draft: SensoryInstructionProposalDraft, prep): SensoryInstructionProposal => ({
    criterion: SENSORY_CHARACTERISTICS_CRITERION,
    path: node.sourceFile!,
    locator: `line:${node.sourceLine!}`,
    instructionText: draft.instructionText,
    original: prep.original,
    confidence: draft.confidence,
    rationale: draft.rationale,
    context: prep.context,
    diff: buildDiff(markup, prep.original, draft.instructionText),
  }),
});

/**
 * Generate sensory-characteristics proposals for every 1.3.3 candidate with a known
 * source location. Back-compat single-criterion wrapper over the semantic loop;
 * returns `[]` when the provider is unavailable or lacks the structured path.
 */
export async function generateSensoryInstructionProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  deps: ProposalDeps = {},
): Promise<SensoryInstructionProposal[]> {
  const grouped = await generateSemanticProposals(violations, aiProvider, [sensoryProducerTool], deps);
  return (grouped.get(SENSORY_CHARACTERISTICS_CRITERION) ?? []) as SensoryInstructionProposal[];
}
