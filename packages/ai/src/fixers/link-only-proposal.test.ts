import { describe, it, expect, vi } from 'vitest';
import type { A11yViolation } from '@a11y-fixer/core';
import { generateLinkOnlyProposals } from './link-only-proposal.js';
import type { AIProvider } from '../provider/index.js';
import type { SourceLineContext } from './source-line.js';

function makeProvider(overrides: Partial<AIProvider> = {}): AIProvider {
  return {
    available: () => true,
    describeImage: vi.fn(),
    suggestAltText: vi.fn(),
    rewriteLinkText: vi.fn(),
    suggestAccessibleName: vi.fn(),
    proposeLinkOnly: vi
      .fn()
      .mockResolvedValue({ linkText: 'See Enterprise pricing', confidence: 0.8, rationale: 'href /pricing' }),
    ...overrides,
  };
}

function violation(file: string | null, line: number | null, wcagId = '2.4.9'): A11yViolation {
  return {
    id: 'link-only-purpose',
    wcagId,
    impact: 'minor',
    description: 'link unclear on its own',
    helpUrl: '',
    nodes: [
      {
        html: `${file}:${line}:1`,
        target: ['a'],
        failureSummary: '',
        sourceFile: file ?? undefined,
        sourceLine: line ?? undefined,
        sourceColumn: 1,
      },
    ],
  } as A11yViolation;
}

const readLine = (line: string, context: string) => async (): Promise<SourceLineContext> => ({ line, context });

describe('generateLinkOnlyProposals', () => {
  it('produces one 2.4.9 proposal per located generic-text link, with context, href, and a diff', async () => {
    const provider = makeProvider();
    const proposals = await generateLinkOnlyProposals([violation('src/Nav.tsx', 8)], provider, {
      readLine: readLine('<a href="/pricing">read more</a>', '<nav>Enterprise plans</nav>'),
    });

    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      criterion: '2.4.9',
      path: 'src/Nav.tsx',
      locator: 'line:8',
      linkText: 'See Enterprise pricing',
      confidence: 0.8,
      href: '/pricing',
    });
    expect(proposals[0].context).toContain('Link href: /pricing');
    expect(proposals[0].context).toContain('Current link text: read more');
    expect(proposals[0].diff).toContain('See Enterprise pricing');
  });

  it('carries the model self-report verbatim (the backend re-gates it)', async () => {
    const provider = makeProvider({
      proposeLinkOnly: vi.fn().mockResolvedValue({ linkText: 'x', confidence: 1, rationale: '' }),
    });
    const proposals = await generateLinkOnlyProposals([violation('a.tsx', 1)], provider, {
      readLine: readLine('<a href="/x">here</a>', 'ctx'),
    });
    expect(proposals[0].confidence).toBe(1); // NOT clamped here — that is the backend's job
  });

  it('skips non-2.4.9 violations, links with no source location, and non-generic current text', async () => {
    const provider = makeProvider();
    const proposals = await generateLinkOnlyProposals(
      [
        violation('a.tsx', 1, '2.4.4'), // wrong criterion (that's the in-context producer)
        violation(null, null), // no location
        violation('b.tsx', 2), // non-generic current text → nothing to propose
      ],
      provider,
      {
        readLine: (file: string) =>
          file === 'b.tsx'
            ? (async () => ({ line: '<a href="/x">Download the Q3 report</a>', context: 'ctx' }))()
            : (async () => ({ line: '<a href="/x">click here</a>', context: 'ctx' }))(),
      },
    );
    expect(proposals).toEqual([]);
  });

  it('returns [] when the provider is unavailable or lacks the structured path', async () => {
    expect(
      await generateLinkOnlyProposals([violation('a.tsx', 1)], makeProvider({ available: () => false })),
    ).toEqual([]);
    expect(
      await generateLinkOnlyProposals([violation('a.tsx', 1)], makeProvider({ proposeLinkOnly: undefined })),
    ).toEqual([]);
  });

  it('skips a link when the provider throws (flag, never guess)', async () => {
    const provider = makeProvider({ proposeLinkOnly: vi.fn().mockRejectedValue(new Error('rate limit')) });
    const proposals = await generateLinkOnlyProposals([violation('a.tsx', 1)], provider, {
      readLine: readLine('<a href="/x">here</a>', 'ctx'),
    });
    expect(proposals).toEqual([]);
  });
});
