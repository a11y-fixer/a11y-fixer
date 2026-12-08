import { describe, it, expect, vi } from 'vitest';
import type { A11yViolation } from '@a11y-fixer/core';
import type { AIProvider } from '../provider/index.js';
import {
  generateSemanticProposals,
  defineProducerTool,
  type ProposalDeps,
} from './semantic-loop.js';

// A violation with one node that has a source location, for the given criterion.
function violation(wcagId: string, line: number): A11yViolation {
  return {
    wcagId,
    nodes: [{ html: `<x>${wcagId}</x>`, sourceFile: 'src/F.tsx', sourceLine: line }],
  } as unknown as A11yViolation;
}

// A provider that is available and answers every propose* method with a fixed draft.
function provider(overrides: Partial<AIProvider> = {}): AIProvider {
  return {
    available: () => true,
    proposeAltText: async () => ({ altText: 'alt', confidence: 0.8, rationale: 'r' }),
    proposeLinkName: async () => ({ linkText: 'link', confidence: 0.8, rationale: 'r' }),
    ...overrides,
  } as unknown as AIProvider;
}

// Never touch the filesystem in the loop test — echo a synthetic source line.
const deps: ProposalDeps = { readLine: async () => ({ line: '<x/>', context: 'ctx' }) };

// Two toy tools keyed on distinct criteria; assemble just tags the proposal with
// its criterion and the model's value so we can assert grouping.
const toolA = defineProducerTool({
  criterion: '1.1.1',
  provider: (ai: AIProvider) => ai.proposeAltText?.bind(ai),
  prepare: (_m, _n, s) => ({ context: s?.context ?? '' }),
  assemble: (node, _markup, draft) =>
    ({ criterion: '1.1.1', path: node.sourceFile!, locator: `line:${node.sourceLine!}`, ...draft }) as never,
});
const toolB = defineProducerTool({
  criterion: '2.4.4',
  provider: (ai: AIProvider) => ai.proposeLinkName?.bind(ai),
  prepare: (_m, _n, s) => ({ context: s?.context ?? '' }),
  assemble: (node, _markup, draft) =>
    ({ criterion: '2.4.4', path: node.sourceFile!, locator: `line:${node.sourceLine!}`, ...draft }) as never,
});

describe('generateSemanticProposals (the semantic agent loop)', () => {
  it('groups proposals by criterion over a single loop invocation across ≥2 tools', async () => {
    const violations = [violation('1.1.1', 10), violation('2.4.4', 20)];
    const grouped = await generateSemanticProposals(violations, provider(), [toolA, toolB], deps);

    expect([...grouped.keys()].sort()).toEqual(['1.1.1', '2.4.4']);
    expect(grouped.get('1.1.1')).toHaveLength(1);
    expect(grouped.get('2.4.4')).toHaveLength(1);
    expect(grouped.get('1.1.1')![0]).toMatchObject({ criterion: '1.1.1', locator: 'line:10' });
    expect(grouped.get('2.4.4')![0]).toMatchObject({ criterion: '2.4.4', locator: 'line:20' });
  });

  it('isolates a throwing criterion: the other still produces its proposals', async () => {
    const violations = [violation('1.1.1', 10), violation('2.4.4', 20)];
    const throwingAlt = provider({
      proposeAltText: vi.fn(async () => {
        throw new Error('model down');
      }),
    });

    const grouped = await generateSemanticProposals(violations, throwingAlt, [toolA, toolB], deps);

    // 1.1.1's node threw → dropped (flag, never guess); 2.4.4 is unaffected.
    expect(grouped.has('1.1.1')).toBe(false);
    expect(grouped.get('2.4.4')).toHaveLength(1);
  });

  it('drops a criterion whose provider method is unsupported, keeps the rest', async () => {
    const violations = [violation('1.1.1', 10), violation('2.4.4', 20)];
    const noLink = provider({ proposeLinkName: undefined });

    const grouped = await generateSemanticProposals(violations, noLink, [toolA, toolB], deps);

    expect(grouped.get('1.1.1')).toHaveLength(1);
    expect(grouped.has('2.4.4')).toBe(false);
  });

  it('returns an empty map when the provider is unavailable', async () => {
    const grouped = await generateSemanticProposals(
      [violation('1.1.1', 10)],
      provider({ available: () => false }),
      [toolA],
      deps,
    );
    expect(grouped.size).toBe(0);
  });

  it('skips a node whose prepare returns null (nothing safe to propose)', async () => {
    const skipTool = defineProducerTool({
      criterion: '1.1.1',
      provider: (ai: AIProvider) => ai.proposeAltText?.bind(ai),
      prepare: () => null,
      assemble: () => ({}) as never,
    });
    const grouped = await generateSemanticProposals([violation('1.1.1', 10)], provider(), [skipTool], deps);
    expect(grouped.size).toBe(0);
  });

  it('skips a node with no source location', async () => {
    const noLoc = { wcagId: '1.1.1', nodes: [{ html: '<x/>' }] } as unknown as A11yViolation;
    const grouped = await generateSemanticProposals([noLoc], provider(), [toolA], deps);
    expect(grouped.size).toBe(0);
  });
});
