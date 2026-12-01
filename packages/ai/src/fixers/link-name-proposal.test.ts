import { describe, it, expect, vi } from 'vitest';
import type { A11yViolation } from '@a11y-fixer/core';
import { generateLinkNameProposals } from './link-name-proposal.js';
import type { AIProvider } from '../provider/index.js';
import type { SourceLineContext } from './source-line.js';

function makeProvider(overrides: Partial<AIProvider> = {}): AIProvider {
  return {
    available: () => true,
    describeImage: vi.fn(),
    suggestAltText: vi.fn(),
    rewriteLinkText: vi.fn(),
    suggestAccessibleName: vi.fn(),
    proposeLinkName: vi
      .fn()
      .mockResolvedValue({ linkText: 'See Enterprise pricing', confidence: 0.8, rationale: 'nav about pricing' }),
    ...overrides,
  };
}

function violation(file: string | null, line: number | null, wcagId = '2.4.4'): A11yViolation {
  return {
    id: 'link-name',
    wcagId,
    impact: 'serious',
    description: 'generic link text',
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

describe('generateLinkNameProposals', () => {
  it('produces one proposal per located generic-text 2.4.4 link, with context, href, and a diff', async () => {
    const provider = makeProvider();
    const proposals = await generateLinkNameProposals([violation('src/Nav.tsx', 8)], provider, {
      readLine: readLine('<a href="/pricing">read more</a>', '<nav>Enterprise plans</nav>'),
    });

    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      criterion: '2.4.4',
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

  it('handles Markdown link syntax for text, href, and the diff', async () => {
    const provider = makeProvider();
    const proposals = await generateLinkNameProposals([violation('docs/guide.md', 3)], provider, {
      readLine: readLine('See [read more](/pricing) for plans.', 'A paragraph about Enterprise pricing.'),
    });

    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({ href: '/pricing', linkText: 'See Enterprise pricing' });
    expect(proposals[0].context).toContain('Current link text: read more');
    expect(proposals[0].context).toContain('Link href: /pricing');
    // The diff rewrites the bracketed label in place (regression: was blank for Markdown).
    expect(proposals[0].diff).toContain('[See Enterprise pricing](/pricing)');
  });

  it('carries the model self-report verbatim (the backend re-gates it)', async () => {
    const provider = makeProvider({
      proposeLinkName: vi.fn().mockResolvedValue({ linkText: 'x', confidence: 1, rationale: '' }),
    });
    const proposals = await generateLinkNameProposals([violation('a.tsx', 1)], provider, {
      readLine: readLine('<a href="/x">here</a>', 'ctx'),
    });
    expect(proposals[0].confidence).toBe(1); // NOT clamped here — that is the backend's job
  });

  it('skips non-2.4.4 violations, links with no source location, and non-generic current text', async () => {
    const provider = makeProvider();
    const proposals = await generateLinkNameProposals(
      [
        violation('a.tsx', 1, '1.1.1'), // wrong criterion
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
      await generateLinkNameProposals([violation('a.tsx', 1)], makeProvider({ available: () => false })),
    ).toEqual([]);
    expect(
      await generateLinkNameProposals([violation('a.tsx', 1)], makeProvider({ proposeLinkName: undefined })),
    ).toEqual([]);
  });

  it('skips a link when the provider throws (flag, never guess)', async () => {
    const provider = makeProvider({ proposeLinkName: vi.fn().mockRejectedValue(new Error('rate limit')) });
    const proposals = await generateLinkNameProposals([violation('a.tsx', 1)], provider, {
      readLine: readLine('<a href="/x">here</a>', 'ctx'),
    });
    expect(proposals).toEqual([]);
  });
});
