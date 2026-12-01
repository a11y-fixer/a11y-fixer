// Shape scan results and alt-text proposals into the plain-text content blocks
// MCP returns to the calling agent.
import type { A11yViolation } from '@a11y-fixer/core';

/** Render a violation list as a compact, agent-readable report. */
export function formatViolations(violations: readonly A11yViolation[]): string {
  if (violations.length === 0) return 'No accessibility violations found.';

  const lines: string[] = [`Found ${violations.length} violation type(s):`, ''];
  for (const v of violations) {
    lines.push(`• [${v.wcagId}] ${v.id} (${v.impact}) — ${v.description}`);
    lines.push(`  help: ${v.helpUrl}`);
    for (const node of v.nodes) {
      const loc =
        node.sourceFile && node.sourceLine
          ? `${node.sourceFile}:${node.sourceLine}${node.sourceColumn ? `:${node.sourceColumn}` : ''}`
          : node.target.join(' ');
      lines.push(`    - ${loc}`);
      if (node.failureSummary) {
        lines.push(`      ${node.failureSummary.replace(/\n/g, ' ')}`);
      }
    }
  }
  return lines.join('\n');
}

export interface GatedProposal {
  path: string;
  locator: string;
  altText: string;
  /** The deterministically gated confidence (0 if vetoed, else ≤ 0.99). */
  confidence: number;
  rationale: string;
  vetoed: boolean;
  vetoReason: string | null;
  /** Whether the gated confidence clears the backend's queue-admission threshold. */
  wouldQueue: boolean;
}

/** Render alt-text PROPOSALS, making the trust boundary explicit. */
export function formatProposals(
  proposals: readonly GatedProposal[],
  provenance: { provider: string; model: string },
): string {
  if (proposals.length === 0) {
    return 'No alt-text proposals: no missing-alt (1.1.1) images with a known source location were found.';
  }

  const lines: string[] = [
    `${proposals.length} alt-text PROPOSAL(s) from ${provenance.provider}/${provenance.model}.`,
    'These are suggestions only — the backend re-applies the deterministic veto floor and signs; this tool never signs or warrants.',
    '',
  ];
  for (const p of proposals) {
    lines.push(`• ${p.path} (${p.locator})`);
    lines.push(`  altText: ${JSON.stringify(p.altText)}`);
    lines.push(`  confidence: ${p.confidence.toFixed(2)} (gated)`);
    if (p.vetoed) {
      lines.push(`  VETOED: ${p.vetoReason ?? 'unknown'} — not a usable proposal.`);
    } else {
      lines.push(`  wouldQueue: ${p.wouldQueue ? 'yes' : 'no (below admission threshold)'}`);
    }
    if (p.rationale) lines.push(`  rationale: ${p.rationale}`);
  }
  return lines.join('\n');
}
