import { describe, it, expect, vi } from 'vitest';
import type { NonTextContrastObservation } from '@a11y-fixer/core';
import {
  buildNonTextContrastReport,
  nonTextContrastConclusion,
  postNonTextContrastCheckRun,
  NON_TEXT_CONTRAST_REPORT_SCHEMA,
  NON_TEXT_CONTRAST_CHECK_RUN_NAME,
} from './non-text-contrast-report.js';
import type { OctokitLike } from './report.js';

function obs(routeName: string, meets: boolean[], settled = true): NonTextContrastObservation {
  return {
    routeName,
    facts: {
      routeLabel: routeName,
      settled,
      targets: meets.map((m, i) => ({ sigHash: `h${i}`, kind: 'control' as const, ratio: m ? 4.5 : 2, meets: m })),
    },
  };
}

describe('nonTextContrastConclusion — local CI signal', () => {
  it('failure when any page has a sub-3:1 element', () => {
    expect(nonTextContrastConclusion([obs('/a', [true]), obs('/b', [true, false])])).toBe('failure');
  });
  it('success when all observed pages pass', () => {
    expect(nonTextContrastConclusion([obs('/a', [true, true])])).toBe('success');
  });
  it('neutral when nothing conclusive', () => {
    expect(nonTextContrastConclusion([obs('/x', [], false)])).toBe('neutral');
    expect(nonTextContrastConclusion([obs('/empty', [])])).toBe('neutral');
    expect(nonTextContrastConclusion([])).toBe('neutral');
  });
});

describe('buildNonTextContrastReport', () => {
  it('ships facts only under the versioned schema', () => {
    const report = buildNonTextContrastReport([obs('/b', [true])], { sha: 'deadbeef', prNumber: 7 });
    expect(report.schema).toBe(NON_TEXT_CONTRAST_REPORT_SCHEMA);
    expect(report.pages[0]).toMatchObject({ routeName: '/b', criterion: '1.4.11' });
    expect(report.pages[0]).not.toHaveProperty('state'); // no verdict travels; backend judges
  });
});

describe('postNonTextContrastCheckRun', () => {
  it('posts the check with its own name, conclusion, and facts text', async () => {
    const create = vi.fn().mockResolvedValue({ data: { id: 1 } });
    const octokit = { rest: { checks: { create, update: vi.fn() }, issues: {} } } as unknown as OctokitLike;
    await postNonTextContrastCheckRun(octokit, { owner: 'o', repo: 'r', sha: 'sha1' }, [obs('/b', [false])], {
      prNumber: 7,
    });
    expect(create).toHaveBeenCalledTimes(1);
    const arg = create.mock.calls[0][0];
    expect(arg.name).toBe(NON_TEXT_CONTRAST_CHECK_RUN_NAME);
    expect(arg.conclusion).toBe('failure');
    expect(JSON.parse(arg.output.text).schema).toBe(NON_TEXT_CONTRAST_REPORT_SCHEMA);
  });
});
