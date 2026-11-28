// The semantic alt-text PROPOSAL contract for `check_run.output.text`, and the
// poster that publishes it. The alt-text agent ships PROPOSALS ONLY — it embeds
// scored alt-text suggestions and NO signed verdict. The check conclusion is
// always `neutral`: a semantic proposal never auto-applies and never blocks a
// merge — it is routed to a human approval queue, and the signed `semantic` claim
// is minted server-side from the same proposal.
//
// Keep this shape in sync with the parser in
// `packages/app/src/conformance/semantic-derive.ts` and the shared contract in
// `@a11y-fixer/core/semantic`.
import {
  SEMANTIC_PROPOSAL_SCHEMA,
  altTextVeto,
  gatedConfidence,
  type AltTextProposal,
  type AltTextProposalReport,
} from '@a11y-fixer/core/semantic';
import type { OctokitLike } from './report.js';

/** The Check Run name the agent posts; must match the app's handler. */
export const SEMANTIC_CHECK_RUN_NAME = 'a11y-fixer-semantic';

/** The agent id + version — provenance for the `semantic` claims. */
export const SEMANTIC_AGENT = 'alt-text-agent';
export const SEMANTIC_AGENT_VERSION = '1';

/** Build the proposals-only envelope under the versioned schema. */
export function buildSemanticReport(
  proposals: AltTextProposal[],
  meta: { sha: string; prNumber: number | null },
): AltTextProposalReport & { sha: string; prNumber: number | null } {
  return {
    schema: SEMANTIC_PROPOSAL_SCHEMA,
    agent: SEMANTIC_AGENT,
    agentVersion: SEMANTIC_AGENT_VERSION,
    proposals,
    sha: meta.sha,
    prNumber: meta.prNumber,
  };
}

/** The backend-authoritative confidence for display (re-runs the shared veto floor). */
function displayConfidence(p: AltTextProposal): number {
  return gatedConfidence(p.confidence, altTextVeto({ altText: p.altText, context: p.context, filename: p.filename }));
}

function summaryMarkdown(proposals: AltTextProposal[]): string {
  const rows = proposals.map(p => {
    const conf = displayConfidence(p);
    const icon = conf > 0 ? '🔸' : '➖';
    const label = conf > 0 ? `${Math.round(conf * 100)}% — \`${p.altText}\`` : 'declined (deterministic veto)';
    return `- ${icon} \`${p.path}:${p.locator}\` — ${label}`;
  });
  return [
    `**Alt-text agent (1.1.1 meaningful alt text)** — ${proposals.length} proposal(s) for human review.`,
    '',
    ...rows,
    '',
    '_Semantic proposals never auto-apply. Each is routed to the approval queue; a reviewer approves before it is warranted._',
  ].join('\n');
}

/**
 * Post the alt-text agent's Check Run: an informational `neutral` conclusion
 * (semantic never blocks a merge), plus the proposals envelope in `output.text`
 * for the backend to re-judge, score, and queue. No-op when there are no proposals.
 */
export async function postSemanticCheckRun(
  octokit: OctokitLike,
  target: { owner: string; repo: string; sha: string },
  proposals: AltTextProposal[],
  opts: { prNumber?: number | null } = {},
): Promise<void> {
  if (proposals.length === 0) return;
  const report = buildSemanticReport(proposals, { sha: target.sha, prNumber: opts.prNumber ?? null });
  const queued = proposals.filter(p => displayConfidence(p) > 0).length;
  await octokit.rest.checks.create({
    owner: target.owner,
    repo: target.repo,
    name: SEMANTIC_CHECK_RUN_NAME,
    head_sha: target.sha,
    status: 'completed',
    conclusion: 'neutral',
    output: {
      title: `${queued} alt-text proposal(s) for review`,
      summary: summaryMarkdown(proposals),
      text: JSON.stringify(report),
    },
  });
}
