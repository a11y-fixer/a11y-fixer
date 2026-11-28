// The Phase 3 alt-text PROPOSAL generator (the Action side of "Action generates,
// app gates"). Unlike the auto-applying `AltTextFixer`, this NEVER writes alt text
// to source: it produces a confidence-scored proposal per missing-alt image for a
// human to approve. It ships FACTS (the proposal + the context/filename the backend
// needs to re-judge), never a verdict — the backend re-applies the deterministic
// veto floor and signs the `semantic` claim. See docs/conformance/phase-3-agent-plan.md.
import type { A11yViolation } from '@a11y-fixer/core';
import { ALT_TEXT_CRITERION, type AltTextProposal } from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';
import { readSourceLine, type SourceLineContext } from './source-line.js';

export interface ProposalDeps {
  /** Source-line reader (injected for tests); defaults to the real filesystem read. */
  readLine?: (file: string, line: number) => Promise<SourceLineContext | null>;
}

/** Build the display diff for a proposed alt attribute (NOT applied to disk). */
function buildAltDiff(markup: string, altText: string): string {
  const after = markup.replace(/<img(\s|>|\/)/i, `<img alt=${JSON.stringify(altText)}$1`);
  return `- ${markup}\n+ ${after}`;
}

/**
 * Generate alt-text proposals for every missing-alt (1.1.1) image with a known
 * source location. Returns `[]` when the provider is unavailable or lacks the
 * structured path — a missing key yields an honest flagged violation elsewhere,
 * never a guess. The `confidence` carried is the model's UNTRUSTED self-report;
 * the backend re-gates it with the shared veto floor.
 */
export async function generateAltTextProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  deps: ProposalDeps = {},
): Promise<AltTextProposal[]> {
  if (!aiProvider.available() || !aiProvider.proposeAltText) return [];
  const readLine = deps.readLine ?? readSourceLine;
  const proposals: AltTextProposal[] = [];

  for (const v of violations) {
    if (v.wcagId !== ALT_TEXT_CRITERION) continue;
    for (const node of v.nodes) {
      // No source location → can't propose a concrete source change; skip.
      if (!node.sourceFile || !node.sourceLine) continue;

      const source = await readLine(node.sourceFile, node.sourceLine);
      const markup = source?.line ?? node.html;
      const srcMatch = markup.match(/src=["']([^"']+)["']/);
      const filename = srcMatch?.[1] ?? null;
      const baseContext = source?.context
        ? `Image element: ${source.line}\nSurrounding code:\n${source.context}`
        : `Image element: ${node.html}`;
      const context = filename ? `${baseContext}\nImage src: ${filename}` : baseContext;

      let draft;
      try {
        draft = await aiProvider.proposeAltText(context);
      } catch {
        continue; // provider error → no proposal (flag, never guess)
      }

      proposals.push({
        path: node.sourceFile,
        locator: `line:${node.sourceLine}`,
        altText: draft.altText,
        confidence: draft.confidence,
        rationale: draft.rationale,
        context,
        filename,
        diff: buildAltDiff(markup, draft.altText),
      });
    }
  }

  return proposals;
}
