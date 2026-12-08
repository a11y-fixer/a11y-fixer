// The Phase 3 semantic AGENT LOOP — the deterministic bucket-dispatch generalization
// of the three hand-copied proposal generators (alt-text 1.1.1, link-purpose 2.4.4,
// sensory-characteristics 1.3.3) into ONE table-driven skeleton. Each governed
// `ai-assisted` criterion is a `ProducerTool` descriptor; this loop iterates
// violations, selects the matching tool by `criterion`, and emits governed
// proposals grouped per criterion for the Action to post on the existing
// `a11y-fixer-semantic` check-run. It ships FACTS (proposals), never a verdict —
// the backend re-applies the shared veto floor and signs the `semantic` claim.
//
// This is orchestration on an unchanged spine: no new ClaimMethod, no ledger /
// schema / verifier change. Adding criterion #4 is one new `ProducerTool`, not a
// new generator plus a new Action block. See docs/conformance/phase-3-agent-loop-plan.md.
import type { A11yViolation } from '@a11y-fixer/core';
import type { SemanticProposal } from '@a11y-fixer/core/semantic';
import type { AIProvider } from '../provider/index.js';
import { readSourceLine, type SourceLineContext } from './source-line.js';

/** One node of a violation — the subset the producers read. */
export type ViolationNode = A11yViolation['nodes'][number];

export interface ProposalDeps {
  /** Source-line reader (injected for tests); defaults to the real filesystem read. */
  readLine?: (file: string, line: number) => Promise<SourceLineContext | null>;
}

/** The per-node candidate a tool's `prepare` yields (always carries the model prompt). */
export interface PreparedCandidate {
  /** The surrounding source context the model is given — also the server-side veto input. */
  context: string;
}

/**
 * A governed semantic producer as a declarative descriptor. The loop supplies the
 * shared skeleton (availability guard, violation/node iteration, source read, the
 * try/catch that flags-never-guesses on a provider throw); the tool supplies only
 * the three things that genuinely differ between criteria.
 */
export interface ProducerTool {
  /** The WCAG criterion this tool proposes for; the loop dispatches violations by it. */
  criterion: string;
  /** The provider's drafting method for this criterion, or undefined when unsupported. */
  provider: (ai: AIProvider) => ((context: string) => Promise<unknown>) | undefined;
  /**
   * Build the model prompt + any derivation fields from the node's source markup,
   * or return null to skip the node (nothing concrete to propose — flagged elsewhere).
   */
  prepare: (
    markup: string,
    node: ViolationNode,
    source: SourceLineContext | null,
  ) => PreparedCandidate | null;
  /** Assemble the typed, governed proposal from the model's (untrusted) draft. */
  assemble: (node: ViolationNode, markup: string, draft: unknown, prep: PreparedCandidate) => SemanticProposal;
}

/**
 * Author a `ProducerTool` with full per-criterion types, erased to the loose
 * `ProducerTool` the heterogeneous loop array holds. Keeps `prepare`/`assemble`
 * type-checked against the tool's own draft/prepared shapes at the definition site.
 */
export function defineProducerTool<D, Prep extends PreparedCandidate, P extends SemanticProposal>(tool: {
  criterion: string;
  provider: (ai: AIProvider) => ((context: string) => Promise<D>) | undefined;
  prepare: (markup: string, node: ViolationNode, source: SourceLineContext | null) => Prep | null;
  assemble: (node: ViolationNode, markup: string, draft: D, prep: Prep) => P;
}): ProducerTool {
  return tool as unknown as ProducerTool;
}

/**
 * Run the semantic loop over `tools`: for every violation, dispatch to the tool
 * whose `criterion` matches and emit a governed proposal per node that has a source
 * location and survives the tool's `prepare`. Returns proposals grouped by criterion
 * (one group → one `a11y-fixer-semantic` check-run). Best-effort per node: a provider
 * throw drops that node only (flag, never guess); an unsupported provider method
 * drops that criterion only. Never applies anything to disk.
 */
export async function generateSemanticProposals(
  violations: readonly A11yViolation[],
  aiProvider: AIProvider,
  tools: readonly ProducerTool[],
  deps: ProposalDeps = {},
): Promise<Map<string, SemanticProposal[]>> {
  const grouped = new Map<string, SemanticProposal[]>();
  if (!aiProvider.available()) return grouped;
  const readLine = deps.readLine ?? readSourceLine;
  const byCriterion = new Map(tools.map(t => [t.criterion, t]));

  for (const v of violations) {
    const tool = byCriterion.get(v.wcagId);
    if (!tool) continue;
    const propose = tool.provider(aiProvider);
    if (!propose) continue; // provider lacks this criterion's method → no proposals for it

    for (const node of v.nodes) {
      // No source location → can't propose a concrete source change; skip.
      if (!node.sourceFile || !node.sourceLine) continue;

      const source = await readLine(node.sourceFile, node.sourceLine);
      const markup = source?.line ?? node.html;
      const prep = tool.prepare(markup, node, source);
      if (!prep) continue; // nothing safe to propose for this node

      let draft: unknown;
      try {
        draft = await propose(prep.context);
      } catch {
        continue; // provider error → no proposal (flag, never guess)
      }

      const proposal = tool.assemble(node, markup, draft, prep);
      const group = grouped.get(tool.criterion);
      if (group) group.push(proposal);
      else grouped.set(tool.criterion, [proposal]);
    }
  }

  return grouped;
}
