// The Phase 3 alt-text PROPOSAL generator (the Action side of "Action generates,
// app gates"). Unlike the auto-applying `AltTextFixer`, this NEVER writes alt text
// to source: it produces a confidence-scored proposal per missing-alt image for a
// human to approve. It ships FACTS (the proposal + the context/filename the backend
// needs to re-judge), never a verdict — the backend re-applies the deterministic
// veto floor and signs the `semantic` claim. See docs/conformance/phase-3-agent-plan.md.
//
// Expressed as a `ProducerTool` over the shared semantic loop (semantic-loop.ts):
// the WCAG filter, per-node source read, and flag-never-guess try/catch live in the
// loop; this file supplies only the alt-text-specific prompt, filename derivation,
// and proposal assembly. The `generateAltTextProposals` wrapper is kept for
// back-compat callers and the existing single-criterion tests.
import type { A11yViolation } from '@a11y-fixer/core';
import {
  ALT_TEXT_CRITERION,
  type AltTextProposal,
  type AltTextProposalDraft,
} from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';
import {
  defineProducerTool,
  generateSemanticProposals,
  type PreparedCandidate,
  type ProposalDeps,
} from './semantic-loop.js';

export type { ProposalDeps };

/** Build the display diff for a proposed alt attribute (NOT applied to disk). */
function buildAltDiff(markup: string, altText: string): string {
  const after = markup.replace(/<img(\s|>|\/)/i, `<img alt=${JSON.stringify(altText)}$1`);
  return `- ${markup}\n+ ${after}`;
}

interface AltPrepared extends PreparedCandidate {
  /** The image `src`/filename, if any — for the filename-only derivation veto. */
  filename: string | null;
}

/**
 * The alt-text (WCAG 1.1.1) producer tool: a proposal per missing-alt image with a
 * known source location. The model's `confidence` is UNTRUSTED; the backend
 * re-gates it with the shared veto floor. No skip rule — every located image is a
 * candidate (a missing source location is honestly flagged elsewhere, never guessed).
 */
export const altTextProducerTool = defineProducerTool({
  criterion: ALT_TEXT_CRITERION,
  provider: (ai: AIProvider) => ai.proposeAltText?.bind(ai),
  prepare: (markup, node, source): AltPrepared => {
    const srcMatch = markup.match(/src=["']([^"']+)["']/);
    const filename = srcMatch?.[1] ?? null;
    const baseContext = source?.context
      ? `Image element: ${source.line}\nSurrounding code:\n${source.context}`
      : `Image element: ${node.html}`;
    const context = filename ? `${baseContext}\nImage src: ${filename}` : baseContext;
    return { context, filename };
  },
  assemble: (node, markup, draft: AltTextProposalDraft, prep): AltTextProposal => ({
    path: node.sourceFile!,
    locator: `line:${node.sourceLine!}`,
    altText: draft.altText,
    confidence: draft.confidence,
    rationale: draft.rationale,
    context: prep.context,
    filename: prep.filename,
    diff: buildAltDiff(markup, draft.altText),
  }),
});

/**
 * Generate alt-text proposals for every missing-alt (1.1.1) image with a known
 * source location. Back-compat single-criterion wrapper over the semantic loop;
 * returns `[]` when the provider is unavailable or lacks the structured path.
 */
export async function generateAltTextProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  deps: ProposalDeps = {},
): Promise<AltTextProposal[]> {
  const grouped = await generateSemanticProposals(violations, aiProvider, [altTextProducerTool], deps);
  return (grouped.get(ALT_TEXT_CRITERION) ?? []) as AltTextProposal[];
}
