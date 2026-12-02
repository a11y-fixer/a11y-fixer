import { describe, it, expect, vi } from 'vitest';
import type { FocusVisibleObservation } from '@a11y-fixer/core';
import {
  buildFocusVisibleReport,
  focusVisibleConclusion,
  postFocusVisibleCheckRun,
  FOCUS_VISIBLE_REPORT_SCHEMA,
  FOCUS_VISIBLE_CHECK_RUN_NAME,
} from './focus-visible-report.js';
import type { OctokitLike } from './report.js';

function obs(routeName: string, hasIndicators: boolean[], settled = true): FocusVisibleObservation {
  return {
    routeName,
    facts: {
      routeLabel: routeName,
      settled,
      targets: hasIndicators.map((hasIndicator, i) => ({ sigHash: `h${i}`, hasIndicator })),
    },
  };
}

describe('focusVisibleConclusion — local CI signal', () => {
  it('failure when any page has an invisible focus indicator', () => {
    expect(focusVisibleConclusion([obs('/a', [true]), obs('/b', [true, false])])).toBe('failure');
  });
  it('success when all observed pages pass', () => {
    expect(focusVisibleConclusion([obs('/a', [true, true])])).toBe('success');
  });
  it('neutral when nothing conclusive', () => {
    expect(focusVisibleConclusion([obs('/x', [], false)])).toBe('neutral');
    expect(focusVisibleConclusion([obs('/empty', [])])).toBe('neutral');
    expect(focusVisibleConclusion([])).toBe('neutral');
  });
});

describe('buildFocusVisibleReport', () => {
  it('ships facts only under the versioned schema', () => {
    const report = buildFocusVisibleReport([obs('/b', [true])], { sha: 'deadbeef', prNumber: 7 });
    expect(report.schema).toBe(FOCUS_VISIBLE_REPORT_SCHEMA);
    expect(report.pages[0]).toMatchObject({ routeName: '/b', criterion: '2.4.7' });
    expect(report.pages[0]).not.toHaveProperty('state'); // no verdict travels; backend judges
  });
});

describe('postFocusVisibleCheckRun', () => {
  it('posts the check with its own name, conclusion, and facts text', async () => {
    const create = vi.fn().mockResolvedValue({ data: { id: 1 } });
    const octokit = { rest: { checks: { create, update: vi.fn() }, issues: {} } } as unknown as OctokitLike;
    await postFocusVisibleCheckRun(octokit, { owner: 'o', repo: 'r', sha: 'sha1' }, [obs('/b', [false])], {
      prNumber: 7,
    });
    expect(create).toHaveBeenCalledTimes(1);
    const arg = create.mock.calls[0][0];
    expect(arg.name).toBe(FOCUS_VISIBLE_CHECK_RUN_NAME);
    expect(arg.conclusion).toBe('failure');
    expect(JSON.parse(arg.output.text).schema).toBe(FOCUS_VISIBLE_REPORT_SCHEMA);
  });
});
