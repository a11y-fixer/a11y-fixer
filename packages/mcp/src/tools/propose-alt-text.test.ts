import { describe, it, expect, vi } from 'vitest';
import type { A11yViolation } from '@a11y-fixer/core';
import type { AltTextProposal } from '@a11y-fixer/core/semantic';
import { registerProposeAltText } from './propose-alt-text.js';
import { CapturingServer } from '../test-harness.js';
import type { ServerDeps } from '../deps.js';

function altViolation(): A11yViolation {
  return {
    id: 'image-alt',
    wcagId: '1.1.1',
    impact: 'critical',
    description: 'Images must have alt text',
    helpUrl: 'https://example.com',
    nodes: [{ html: '<img src="chart.png">', target: ['img'], failureSummary: 'no alt', sourceFile: '/x/Page.tsx', sourceLine: 4 }],
  };
}

function proposal(over: Partial<AltTextProposal>): AltTextProposal {
  return {
    path: '/x/Page.tsx',
    locator: 'line:4',
    altText: 'A quarterly revenue bar chart trending upward',
    confidence: 0.8,
    rationale: 'Describes the chart content',
    context: 'Image element: <img src="chart.png">\nImage src: chart.png',
    filename: 'chart.png',
    diff: null,
    ...over,
  };
}

function makeDeps(proposals: AltTextProposal[], available = true): ServerDeps {
  return {
    scanSource: vi.fn(async () => [altViolation()]) as never,
    loadProposer: async () =>
      available
        ? { available: true, provider: 'anthropic', model: 'claude-haiku-4-5', generate: async () => proposals }
        : { available: false, reason: 'no key' },
    resolveBackend: () => null,
    resolveInstallationId: () => null,
    makeClient: () => {
      throw new Error('unused');
    },
  };
}

async function callPropose(deps: ServerDeps, args: Record<string, unknown>) {
  const cap = new CapturingServer();
  registerProposeAltText(cap.asMcpServer(), deps);
  return cap.call('propose_alt_text', args);
}

describe('propose_alt_text', () => {
  it('requires file or dir', async () => {
    const res = await callPropose(makeDeps([]), {});
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/Provide either `file` or `dir`/);
  });

  it('returns an honest message when the provider is unavailable (never guesses)', async () => {
    const res = await callPropose(makeDeps([], false), { dir: '.' });
    expect(res.isError).toBe(false);
    expect(res.text).toMatch(/No alt-text proposals: no key/);
  });

  it('clamps a good proposal to the gated confidence ceiling and marks it queueable', async () => {
    const res = await callPropose(makeDeps([proposal({ confidence: 5 })]), { dir: '.' });
    expect(res.text).toMatch(/confidence: 0\.99 \(gated\)/);
    expect(res.text).toMatch(/wouldQueue: yes/);
    expect(res.text).toMatch(/PROPOSAL/);
    expect(res.text).toMatch(/never signs/);
  });

  it('vetoes a degenerate proposal to confidence 0', async () => {
    const res = await callPropose(
      makeDeps([proposal({ altText: 'I cannot determine the image content', confidence: 0.9 })]),
      { file: '/x/Page.tsx' },
    );
    expect(res.text).toMatch(/confidence: 0\.00 \(gated\)/);
    expect(res.text).toMatch(/VETOED/);
  });

  it('marks a low-confidence proposal as not queueable', async () => {
    const res = await callPropose(makeDeps([proposal({ confidence: 0.3 })]), { dir: '.' });
    expect(res.text).toMatch(/confidence: 0\.30 \(gated\)/);
    expect(res.text).toMatch(/wouldQueue: no/);
  });

  it('reports when there are no proposals', async () => {
    const res = await callPropose(makeDeps([]), { dir: '.' });
    expect(res.text).toMatch(/No alt-text proposals/);
  });
});
