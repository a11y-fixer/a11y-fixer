// The Phase 3 sensory-characteristics PROPOSAL generator (the Action side of
// "Action generates, app gates") for WCAG 1.3.3. The structural twin of
// `link-name-proposal.ts`: it NEVER writes source — it produces a
// confidence-scored reworded instruction per flagged candidate for a human to
// approve. It ships FACTS (the proposal + the original instruction + context the
// backend needs to re-judge), never a verdict — the backend re-applies the
// deterministic veto floor and signs the `semantic` claim.
import type { A11yViolation } from '@a11y-fixer/core';
import { stripTags } from '@a11y-fixer/core';
import {
  SENSORY_CHARACTERISTICS_CRITERION,
  type SensoryInstructionProposal,
} from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';
import { readSourceLine, type SourceLineContext } from './source-line.js';

export interface SensoryProposalDeps {
  /** Source-line reader (injected for tests); defaults to the real filesystem read. */
  readLine?: (file: string, line: number) => Promise<SourceLineContext | null>;
}

/** Build the display diff for a proposed instruction rewrite (NOT applied to disk). */
function buildDiff(markup: string, original: string, rewritten: string): string {
  const after = original ? markup.replace(original, rewritten) : markup;
  return `- ${markup}\n+ ${after}`;
}

/**
 * Generate sensory-characteristics proposals for every 1.3.3 candidate with a
 * known source location. Returns `[]` when the provider is unavailable or lacks
 * the structured path — a missing key yields an honest flagged violation
 * elsewhere, never a guess. The `confidence` carried is the model's UNTRUSTED
 * self-report; the backend re-gates it with the shared veto floor.
 */
export async function generateSensoryInstructionProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  deps: SensoryProposalDeps = {},
): Promise<SensoryInstructionProposal[]> {
  if (!aiProvider.available() || !aiProvider.proposeSensoryInstruction) return [];
  const readLine = deps.readLine ?? readSourceLine;
  const proposals: SensoryInstructionProposal[] = [];

  for (const v of violations) {
    if (v.wcagId !== SENSORY_CHARACTERISTICS_CRITERION) continue;
    for (const node of v.nodes) {
      // No source location → can't propose a concrete source change; skip.
      if (!node.sourceFile || !node.sourceLine) continue;

      const source = await readLine(node.sourceFile, node.sourceLine);
      const markup = source?.line ?? node.html;
      const original = stripTags(markup);
      if (!original) continue;

      const context = [
        source?.context
          ? `Instruction line: ${source.line}\nSurrounding code:\n${source.context}`
          : `Instruction element: ${node.html}`,
        `Current instruction: ${original}`,
      ]
        .filter(Boolean)
        .join('\n');

      let draft;
      try {
        draft = await aiProvider.proposeSensoryInstruction(context);
      } catch {
        continue; // provider error → no proposal (flag, never guess)
      }

      proposals.push({
        criterion: SENSORY_CHARACTERISTICS_CRITERION,
        path: node.sourceFile,
        locator: `line:${node.sourceLine}`,
        instructionText: draft.instructionText,
        original,
        confidence: draft.confidence,
        rationale: draft.rationale,
        context,
        diff: buildDiff(markup, original, draft.instructionText),
      });
    }
  }

  return proposals;
}
