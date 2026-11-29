import { describe, it, expect, vi } from 'vitest';
import type { AltTextProposal } from '@a11y-fixer/core/semantic';
import {
  buildSemanticReport,
  postSemanticCheckRun,
  SEMANTIC_CHECK_RUN_NAME,
  SEMANTIC_AGENT,
  SEMANTIC_AGENT_VERSION,
} from './semantic-report.js';
import { SEMANTIC_PROPOSAL_SCHEMA } from '@a11y-fixer/core/semantic';
import type { OctokitLike } from './report.js';

function proposal(over: Partial<AltTextProposal> = {}): AltTextProposal {
  return {
    path: 'src/P.tsx',
    locator: 'line:12',
    altText: 'A smiling model in a jacket',
    confidence: 0.82,
    rationale: 'product section',
    context: '<section>jacket</section>\nImage src: jacket.jpg',
    filename: 'jacket.jpg',
    diff: '- <img src="jacket.jpg">\n+ <img alt="..." src="jacket.jpg">',
    ...over,
  };
}

describe('buildSemanticReport', () => {
  it('ships proposals only under the versioned schema with agent provenance', () => {
    const report = buildSemanticReport([proposal()], { sha: 'deadbeef', prNumber: 7 });
    expect(report.schema).toBe(SEMANTIC_PROPOSAL_SCHEMA);
    expect(report.agent).toBe(SEMANTIC_AGENT);
    expect(report.agentVersion).toBe(SEMANTIC_AGENT_VERSION);
    // No gated/verdict field travels — the backend re-judges from the raw self-report.
    expect(report.proposals[0]).not.toHaveProperty('state');
    expect(report.proposals[0].confidence).toBe(0.82);
  });
});

describe('postSemanticCheckRun', () => {
  const octokitWith = (create: ReturnType<typeof vi.fn>) =>
    ({ rest: { checks: { create, update: vi.fn() }, issues: {} } }) as unknown as OctokitLike;

  it('posts a neutral check (semantic never blocks) carrying the proposals text', async () => {
    const create = vi.fn().mockResolvedValue({ data: { id: 1 } });
    await postSemanticCheckRun(octokitWith(create), { owner: 'o', repo: 'r', sha: 'sha1' }, [proposal()], {
      prNumber: 7,
    });
    expect(create).toHaveBeenCalledTimes(1);
    const arg = create.mock.calls[0][0];
    expect(arg.name).toBe(SEMANTIC_CHECK_RUN_NAME);
    expect(arg.conclusion).toBe('neutral');
    expect(JSON.parse(arg.output.text).schema).toBe(SEMANTIC_PROPOSAL_SCHEMA);
  });

  it('is a no-op with no proposals', async () => {
    const create = vi.fn();
    await postSemanticCheckRun(octokitWith(create), { owner: 'o', repo: 'r', sha: 'sha1' }, []);
    expect(create).not.toHaveBeenCalled();
  });
});
