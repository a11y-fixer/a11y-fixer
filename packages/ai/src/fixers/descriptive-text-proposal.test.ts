import { describe, it, expect, vi } from 'vitest';
import type { A11yViolation } from '@a11y-fixer/core';
import { generateDescriptiveTextProposals } from './descriptive-text-proposal.js';
import type { AIProvider } from '../provider/index.js';
import type { SourceLineContext } from './source-line.js';

function makeProvider(overrides: Partial<AIProvider> = {}): AIProvider {
  return {
    available: () => true,
    describeImage: vi.fn(),
    suggestAltText: vi.fn(),
    rewriteLinkText: vi.fn(),
    suggestAccessibleName: vi.fn(),
    proposeDescriptiveText: vi.fn().mockResolvedValue({
      descriptiveText: 'Pricing plans',
      confidence: 0.8,
      rationale: 'the section lists pricing tiers',
    }),
    ...overrides,
  };
}

function violation(file: string | null, line: number | null, wcagId = '2.4.6'): A11yViolation {
  return {
    id: 'vague-heading-label',
    wcagId,
    impact: 'moderate',
    description: 'vague heading',
    helpUrl: '',
    nodes: [
      {
        html: `${file}:${line}:1`,
        target: ['h2'],
        failureSummary: '',
        sourceFile: file ?? undefined,
        sourceLine: line ?? undefined,
        sourceColumn: 1,
      },
    ],
  } as A11yViolation;
}

const readLine = (line: string, context: string) => async (): Promise<SourceLineContext> => ({ line, context });

describe('generateDescriptiveTextProposals', () => {
  it('produces one proposal per located 2.4.6 candidate, with original, context, and a diff', async () => {
    const provider = makeProvider();
    const proposals = await generateDescriptiveTextProposals([violation('page.html', 7)], provider, {
      readLine: readLine('<h2>Section</h2>', '<section>…pricing tiers…</section>'),
    });

    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      criterion: '2.4.6',
      path: 'page.html',
      locator: 'line:7',
      descriptiveText: 'Pricing plans',
      confidence: 0.8,
    });
    expect(proposals[0].original).toBe('Section');
    expect(proposals[0].context).toContain('Current heading/label: Section');
    expect(proposals[0].diff).toContain('Pricing plans');
  });

  it('carries the model self-report verbatim (the backend re-gates it)', async () => {
    const provider = makeProvider({
      proposeDescriptiveText: vi.fn().mockResolvedValue({ descriptiveText: 'x', confidence: 1, rationale: '' }),
    });
    const proposals = await generateDescriptiveTextProposals([violation('a.html', 1)], provider, {
      readLine: readLine('<h2>More</h2>', 'ctx'),
    });
    expect(proposals[0].confidence).toBe(1); // NOT clamped here — the backend's job
  });

  it('skips non-2.4.6 violations and candidates with no source location', async () => {
    const provider = makeProvider();
    const proposals = await generateDescriptiveTextProposals(
      [violation('a.html', 1, '1.1.1'), violation(null, null)],
      provider,
      { readLine: readLine('<h2>Section</h2>', 'ctx') },
    );
    expect(proposals).toEqual([]);
  });

  it('returns [] when the provider is unavailable or lacks the structured path', async () => {
    expect(
      await generateDescriptiveTextProposals([violation('a.html', 1)], makeProvider({ available: () => false })),
    ).toEqual([]);
    expect(
      await generateDescriptiveTextProposals(
        [violation('a.html', 1)],
        makeProvider({ proposeDescriptiveText: undefined }),
      ),
    ).toEqual([]);
  });

  it('skips a candidate when the provider throws (flag, never guess)', async () => {
    const provider = makeProvider({
      proposeDescriptiveText: vi.fn().mockRejectedValue(new Error('rate limit')),
    });
    const proposals = await generateDescriptiveTextProposals([violation('a.html', 1)], provider, {
      readLine: readLine('<h2>Section</h2>', 'ctx'),
    });
    expect(proposals).toEqual([]);
  });
});
