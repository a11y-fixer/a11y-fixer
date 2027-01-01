// The semantic PROPOSAL contract for `check_run.output.text`, and the poster that
// publishes it. A semantic agent ships PROPOSALS ONLY — it embeds scored
// suggestions and NO signed verdict. The check conclusion is always `neutral`: a
// semantic proposal never auto-applies and never blocks a merge — it is routed to
// a human approval queue, and the signed `semantic` claim is minted server-side
// from the same proposal.
//
// One check-run report carries ONE criterion's proposals from ONE agent (alt-text
// or link-purpose), so claim provenance and per-report telemetry stay clean; each
// agent posts its own `a11y-fixer-semantic` run. Keep this shape in sync with the
// parser in `packages/app/src/conformance/semantic-derive.ts` and the shared
// contract in `@a11y-fixer/core/semantic`.
import {
  SEMANTIC_PROPOSAL_SCHEMA,
  semanticVeto,
  semanticValue,
  gatedConfidence,
  type SemanticProposal,
} from '@a11y-fixer/core/semantic';
import type { OctokitLike } from './report.js';

/** The Check Run name every semantic agent posts; must match the app's handler. */
export const SEMANTIC_CHECK_RUN_NAME = 'a11y-fixer-semantic';

/** A semantic agent's provenance (id + version) and human-facing label. */
export interface SemanticAgent {
  id: string;
  version: string;
  /** Short description for the check-run summary, e.g. `1.1.1 meaningful alt text`. */
  label: string;
}

/** The alt-text agent (WCAG 1.1.1) — the default for back-compat callers. */
export const ALT_TEXT_AGENT: SemanticAgent = {
  id: 'alt-text-agent',
  version: '1',
  label: '1.1.1 meaningful alt text',
};

/** The link-purpose agent (WCAG 2.4.4). */
export const LINK_NAME_AGENT: SemanticAgent = {
  id: 'link-name-agent',
  version: '1',
  label: '2.4.4 link purpose (in context)',
};

/** The link-purpose (link only) agent (WCAG 2.4.9, Level AAA). */
export const LINK_ONLY_AGENT: SemanticAgent = {
  id: 'link-only-agent',
  version: '1',
  label: '2.4.9 link purpose (link only)',
};

/** The sensory-characteristics agent (WCAG 1.3.3). */
export const SENSORY_AGENT: SemanticAgent = {
  id: 'sensory-characteristics-agent',
  version: '1',
  label: '1.3.3 sensory characteristics',
};

/** The headings-and-labels agent (WCAG 2.4.6). */
export const DESCRIPTIVE_TEXT_AGENT: SemanticAgent = {
  id: 'descriptive-text-agent',
  version: '1',
  label: '2.4.6 headings and labels',
};

/** The images-of-text agent (WCAG 1.4.5) — the first vision producer. */
export const IMAGE_TEXT_AGENT: SemanticAgent = {
  id: 'images-of-text-agent',
  version: '1',
  label: '1.4.5 images of text',
};

/** Back-compat aliases (the alt-text agent was the only one when these were added). */
export const SEMANTIC_AGENT = ALT_TEXT_AGENT.id;
export const SEMANTIC_AGENT_VERSION = ALT_TEXT_AGENT.version;

/** The proposals-only report envelope. */
export interface SemanticReport {
  schema: string;
  agent: string | null;
  agentVersion: string | null;
  proposals: SemanticProposal[];
}

/** Build the proposals-only envelope under the versioned schema. */
export function buildSemanticReport(
  proposals: SemanticProposal[],
  meta: { sha: string; prNumber: number | null },
  agent: SemanticAgent = ALT_TEXT_AGENT,
): SemanticReport & { sha: string; prNumber: number | null } {
  return {
    schema: SEMANTIC_PROPOSAL_SCHEMA,
    agent: agent.id,
    agentVersion: agent.version,
    proposals,
    sha: meta.sha,
    prNumber: meta.prNumber,
  };
}

/** The backend-authoritative confidence for display (re-runs the shared veto floor). */
function displayConfidence(p: SemanticProposal): number {
  return gatedConfidence(p.confidence, semanticVeto(p));
}

function summaryMarkdown(proposals: SemanticProposal[], agent: SemanticAgent): string {
  const rows = proposals.map(p => {
    const conf = displayConfidence(p);
    const icon = conf > 0 ? '🔸' : '➖';
    const label = conf > 0 ? `${Math.round(conf * 100)}% — \`${semanticValue(p)}\`` : 'declined (deterministic veto)';
    return `- ${icon} \`${p.path}:${p.locator}\` — ${label}`;
  });
  return [
    `**Semantic agent (${agent.label})** — ${proposals.length} proposal(s) for human review.`,
    '',
    ...rows,
    '',
    '_Semantic proposals never auto-apply. Each is routed to the approval queue; a reviewer approves before it is warranted._',
  ].join('\n');
}

/**
 * Post a semantic agent's Check Run: an informational `neutral` conclusion
 * (semantic never blocks a merge), plus the proposals envelope in `output.text`
 * for the backend to re-judge, score, and queue. No-op when there are no proposals.
 */
export async function postSemanticCheckRun(
  octokit: OctokitLike,
  target: { owner: string; repo: string; sha: string },
  proposals: SemanticProposal[],
  opts: { prNumber?: number | null; agent?: SemanticAgent } = {},
): Promise<void> {
  if (proposals.length === 0) return;
  const agent = opts.agent ?? ALT_TEXT_AGENT;
  const report = buildSemanticReport(proposals, { sha: target.sha, prNumber: opts.prNumber ?? null }, agent);
  const queued = proposals.filter(p => displayConfidence(p) > 0).length;
  await octokit.rest.checks.create({
    owner: target.owner,
    repo: target.repo,
    name: SEMANTIC_CHECK_RUN_NAME,
    head_sha: target.sha,
    status: 'completed',
    conclusion: 'neutral',
    output: {
      title: `${queued} ${agent.label} proposal(s) for review`,
      summary: summaryMarkdown(proposals, agent),
      text: JSON.stringify(report),
    },
  });
}
