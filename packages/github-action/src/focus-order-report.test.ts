import { describe, it, expect, vi } from 'vitest';
import type { FocusOrderObservation } from '@a11y-fixer/core';
import {
  buildFocusOrderReport,
  focusOrderConclusion,
  postFocusOrderCheckRun,
  FOCUS_ORDER_REPORT_SCHEMA,
  FOCUS_ORDER_CHECK_RUN_NAME,
} from './focus-order-report.js';
import type { OctokitLike } from './report.js';

/** `ys` are the vertical centers, in tab order. */
function obs(routeName: string, ys: number[], settled = true): FocusOrderObservation {
  return {
    routeName,
    facts: {
      routeLabel: routeName,
      settled,
      targets: ys.map((y, i) => ({ sigHash: `h${i}`, x: 0, y, width: 100, height: 20 })),
    },
  };
}

describe('focusOrderConclusion — local CI signal', () => {
  it('failure when a page tab order regresses the visual order', () => {
    expect(focusOrderConclusion([obs('/a', [0, 100]), obs('/b', [0, 300, 100])])).toBe('failure');
  });
  it('success when all observed pages pass', () => {
    expect(focusOrderConclusion([obs('/a', [0, 100, 200])])).toBe('success');
  });
  it('neutral when nothing conclusive', () => {
    expect(focusOrderConclusion([obs('/x', [0, 100], false)])).toBe('neutral');
    expect(focusOrderConclusion([obs('/one', [0])])).toBe('neutral');
    expect(focusOrderConclusion([])).toBe('neutral');
  });
});

describe('buildFocusOrderReport', () => {
  it('ships facts only under the versioned schema', () => {
    const report = buildFocusOrderReport([obs('/b', [0, 100])], { sha: 'deadbeef', prNumber: 7 });
    expect(report.schema).toBe(FOCUS_ORDER_REPORT_SCHEMA);
    expect(report.pages[0]).toMatchObject({ routeName: '/b', criterion: '2.4.3' });
    expect(report.pages[0]).not.toHaveProperty('state'); // no verdict travels; backend judges
  });
});

describe('postFocusOrderCheckRun', () => {
  it('posts the check with its own name, conclusion, and facts text', async () => {
    const create = vi.fn().mockResolvedValue({ data: { id: 1 } });
    const octokit = { rest: { checks: { create, update: vi.fn() }, issues: {} } } as unknown as OctokitLike;
    await postFocusOrderCheckRun(octokit, { owner: 'o', repo: 'r', sha: 'sha1' }, [obs('/b', [0, 300, 100])], {
      prNumber: 7,
    });
    expect(create).toHaveBeenCalledTimes(1);
    const arg = create.mock.calls[0][0];
    expect(arg.name).toBe(FOCUS_ORDER_CHECK_RUN_NAME);
    expect(arg.conclusion).toBe('failure');
    expect(JSON.parse(arg.output.text).schema).toBe(FOCUS_ORDER_REPORT_SCHEMA);
  });
});
