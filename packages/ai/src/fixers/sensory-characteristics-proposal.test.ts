import { describe, it, expect, vi } from 'vitest';
import type { A11yViolation } from '@a11y-fixer/core';
import { generateSensoryInstructionProposals } from './sensory-characteristics-proposal.js';
import type { AIProvider } from '../provider/index.js';
import type { SourceLineContext } from './source-line.js';

function makeProvider(overrides: Partial<AIProvider> = {}): AIProvider {
  return {
    available: () => true,
    describeImage: vi.fn(),
    suggestAltText: vi.fn(),
    rewriteLinkText: vi.fn(),
    suggestAccessibleName: vi.fn(),
    proposeSensoryInstruction: vi.fn().mockResolvedValue({
      instructionText: 'Click the "Save" button to continue',
      confidence: 0.8,
      rationale: 'the toolbar has a Save button',
    }),
    ...overrides,
  };
}

function violation(file: string | null, line: number | null, wcagId = '1.3.3'): A11yViolation {
  return {
    id: 'sensory-instruction',
    wcagId,
    impact: 'moderate',
    description: 'sensory instruction',
    helpUrl: '',
    nodes: [
      {
        html: `${file}:${line}:1`,
        target: ['p'],
        failureSummary: '',
        sourceFile: file ?? undefined,
        sourceLine: line ?? undefined,
        sourceColumn: 1,
      },
    ],
  } as A11yViolation;
}

const readLine = (line: string, context: string) => async (): Promise<SourceLineContext> => ({ line, context });

describe('generateSensoryInstructionProposals', () => {
  it('produces one proposal per located 1.3.3 candidate, with original, context, and a diff', async () => {
    const provider = makeProvider();
    const proposals = await generateSensoryInstructionProposals([violation('help.html', 4)], provider, {
      readLine: readLine(
        '<p>Click the green button on the right to continue.</p>',
        '<main>A toolbar with a Save button</main>',
      ),
    });

    expect(proposals).toHaveLength(1);
    expect(proposals[0]).toMatchObject({
      criterion: '1.3.3',
      path: 'help.html',
      locator: 'line:4',
      instructionText: 'Click the "Save" button to continue',
      confidence: 0.8,
    });
    expect(proposals[0].original).toBe('Click the green button on the right to continue.');
    expect(proposals[0].context).toContain('Current instruction: Click the green button on the right to continue.');
    expect(proposals[0].diff).toContain('Click the "Save" button to continue');
  });

  it('carries the model self-report verbatim (the backend re-gates it)', async () => {
    const provider = makeProvider({
      proposeSensoryInstruction: vi.fn().mockResolvedValue({ instructionText: 'x', confidence: 1, rationale: '' }),
    });
    const proposals = await generateSensoryInstructionProposals([violation('a.html', 1)], provider, {
      readLine: readLine('<p>Click the red icon below.</p>', 'ctx'),
    });
    expect(proposals[0].confidence).toBe(1); // NOT clamped here — the backend's job
  });

  it('skips non-1.3.3 violations and candidates with no source location', async () => {
    const provider = makeProvider();
    const proposals = await generateSensoryInstructionProposals(
      [violation('a.html', 1, '1.1.1'), violation(null, null)],
      provider,
      { readLine: readLine('<p>Click the red icon below.</p>', 'ctx') },
    );
    expect(proposals).toEqual([]);
  });

  it('returns [] when the provider is unavailable or lacks the structured path', async () => {
    expect(
      await generateSensoryInstructionProposals([violation('a.html', 1)], makeProvider({ available: () => false })),
    ).toEqual([]);
    expect(
      await generateSensoryInstructionProposals(
        [violation('a.html', 1)],
        makeProvider({ proposeSensoryInstruction: undefined }),
      ),
    ).toEqual([]);
  });

  it('skips a candidate when the provider throws (flag, never guess)', async () => {
    const provider = makeProvider({
      proposeSensoryInstruction: vi.fn().mockRejectedValue(new Error('rate limit')),
    });
    const proposals = await generateSensoryInstructionProposals([violation('a.html', 1)], provider, {
      readLine: readLine('<p>Click the red icon below.</p>', 'ctx'),
    });
    expect(proposals).toEqual([]);
  });
});
