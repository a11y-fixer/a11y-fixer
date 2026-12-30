import { describe, it, expect, vi } from 'vitest';
import type { A11yViolation } from '@a11y-fixer/core';
import { generateErrorSuggestionProposals } from './error-suggestion-proposal.js';
import type { AIProvider } from '../provider/index.js';
import type { SourceLineContext } from './source-line.js';

function makeProvider(overrides: Partial<AIProvider> = {}): AIProvider {
  return {
    available: () => true,
    describeImage: vi.fn(),
    suggestAltText: vi.fn(),
    rewriteLinkText: vi.fn(),
    suggestAccessibleName: vi.fn(),
    proposeErrorSuggestion: vi.fn().mockResolvedValue({
      suggestionText: 'Enter an email like name@example.com',
      confidence: 0.8,
      rationale: 'the field is an email input',
    }),
    ...overrides,
  };
}

function violation(file: string | null, line: number | null, wcagId = '3.3.3'): A11yViolation {
  return {
    id: 'error-suggestion-missing',
    wcagId,
    impact: 'moderate',
    description: 'error message without a suggestion',
    helpUrl: '',
    nodes: [
      {
        html: `${file}:${line}:1`,
        target: ['span'],
        failureSummary: '',
        sourceFile: file ?? undefined,
        sourceLine: line ?? undefined,
        sourceColumn: 1,
      },
    ],
  } as A11yViolation;
}

const readLine = (line: string, context: string) => async (): Promise<SourceLineContext> => ({ line, context });

describe('generateErrorSuggestionProposals', () => {
  it('produces one proposal per located 3.3.3 candidate, with original, context, and a diff', async () => {
    const provider = makeProvider();
    const proposals = await generateErrorSuggestionProposals([violation('form.html', 7)], provider, {
      readLine: readLine('<span role="alert">Invalid</span>', '<input type="email" name="email" />'),
    });

    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      criterion: '3.3.3',
      path: 'form.html',
      locator: 'line:7',
      suggestionText: 'Enter an email like name@example.com',
      confidence: 0.8,
    });
    expect(proposals[0].original).toBe('Invalid');
    expect(proposals[0].context).toContain('Current error message: Invalid');
    expect(proposals[0].diff).toContain('Enter an email like name@example.com');
  });

  it('carries the model self-report verbatim (the backend re-gates it)', async () => {
    const provider = makeProvider({
      proposeErrorSuggestion: vi.fn().mockResolvedValue({ suggestionText: 'x', confidence: 1, rationale: '' }),
    });
    const proposals = await generateErrorSuggestionProposals([violation('a.html', 1)], provider, {
      readLine: readLine('<span role="alert">Required</span>', 'ctx'),
    });
    expect(proposals[0].confidence).toBe(1); // NOT clamped here — the backend's job
  });

  it('skips non-3.3.3 violations and candidates with no source location', async () => {
    const provider = makeProvider();
    const proposals = await generateErrorSuggestionProposals(
      [violation('a.html', 1, '1.1.1'), violation(null, null)],
      provider,
      { readLine: readLine('<span role="alert">Invalid</span>', 'ctx') },
    );
    expect(proposals).toEqual([]);
  });

  it('returns [] when the provider is unavailable or lacks the structured path', async () => {
    expect(
      await generateErrorSuggestionProposals([violation('a.html', 1)], makeProvider({ available: () => false })),
    ).toEqual([]);
    expect(
      await generateErrorSuggestionProposals(
        [violation('a.html', 1)],
        makeProvider({ proposeErrorSuggestion: undefined }),
      ),
    ).toEqual([]);
  });

  it('skips a candidate when the provider throws (flag, never guess)', async () => {
    const provider = makeProvider({
      proposeErrorSuggestion: vi.fn().mockRejectedValue(new Error('rate limit')),
    });
    const proposals = await generateErrorSuggestionProposals([violation('a.html', 1)], provider, {
      readLine: readLine('<span role="alert">Invalid</span>', 'ctx'),
    });
    expect(proposals).toEqual([]);
  });
});
