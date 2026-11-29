import { describe, it, expect, vi } from 'vitest';
import type { A11yViolation } from '@a11y-fixer/core';
import { generateAltTextProposals } from './alt-text-proposal.js';
import type { AIProvider } from '../provider/index.js';
import type { SourceLineContext } from './source-line.js';

function makeProvider(overrides: Partial<AIProvider> = {}): AIProvider {
  return {
    available: () => true,
    describeImage: vi.fn(),
    suggestAltText: vi.fn(),
    rewriteLinkText: vi.fn(),
    suggestAccessibleName: vi.fn(),
    proposeAltText: vi
      .fn()
      .mockResolvedValue({ altText: 'A smiling model in a jacket', confidence: 0.8, rationale: 'product section' }),
    ...overrides,
  };
}

function violation(file: string | null, line: number | null, wcagId = '1.1.1'): A11yViolation {
  return {
    id: 'alt-text',
    wcagId,
    impact: 'serious',
    description: 'img missing alt',
    helpUrl: '',
    nodes: [
      {
        html: `${file}:${line}:1`,
        target: ['img'],
        failureSummary: '',
        sourceFile: file ?? undefined,
        sourceLine: line ?? undefined,
        sourceColumn: 1,
      },
    ],
  } as A11yViolation;
}

const readLine = (line: string, context: string) => async (): Promise<SourceLineContext> => ({ line, context });

describe('generateAltTextProposals', () => {
  it('produces one proposal per located 1.1.1 image, with context, filename, and a diff', async () => {
    const provider = makeProvider();
    const proposals = await generateAltTextProposals([violation('src/P.tsx', 12)], provider, {
      readLine: readLine('<img src="jacket.jpg" />', '<section>jacket</section>'),
    });

    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      path: 'src/P.tsx',
      locator: 'line:12',
      altText: 'A smiling model in a jacket',
      confidence: 0.8,
      filename: 'jacket.jpg',
    });
    expect(proposals[0].context).toContain('Image src: jacket.jpg');
    expect(proposals[0].diff).toContain('alt="A smiling model in a jacket"');
  });

  it('carries the model self-report verbatim (the backend re-gates it)', async () => {
    const provider = makeProvider({
      proposeAltText: vi.fn().mockResolvedValue({ altText: 'x', confidence: 1, rationale: '' }),
    });
    const proposals = await generateAltTextProposals([violation('a.tsx', 1)], provider, {
      readLine: readLine('<img src="x.png">', 'ctx'),
    });
    expect(proposals[0].confidence).toBe(1); // NOT clamped here — that is the backend's job
  });

  it('skips non-1.1.1 violations and images with no source location', async () => {
    const provider = makeProvider();
    const proposals = await generateAltTextProposals(
      [violation('a.tsx', 1, '2.4.4'), violation(null, null)],
      provider,
      { readLine: readLine('<img>', 'ctx') },
    );
    expect(proposals).toEqual([]);
  });

  it('returns [] when the provider is unavailable or lacks the structured path', async () => {
    expect(
      await generateAltTextProposals([violation('a.tsx', 1)], makeProvider({ available: () => false })),
    ).toEqual([]);
    expect(
      await generateAltTextProposals([violation('a.tsx', 1)], makeProvider({ proposeAltText: undefined })),
    ).toEqual([]);
  });

  it('skips an image when the provider throws (flag, never guess)', async () => {
    const provider = makeProvider({ proposeAltText: vi.fn().mockRejectedValue(new Error('rate limit')) });
    const proposals = await generateAltTextProposals([violation('a.tsx', 1)], provider, {
      readLine: readLine('<img src="x.png">', 'ctx'),
    });
    expect(proposals).toEqual([]);
  });
});
