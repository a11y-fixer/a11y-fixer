import { describe, it, expect, vi } from 'vitest';
import type { HoverFocusObservation } from '@a11y-fixer/core';
import {
  buildHoverFocusReport,
  hoverFocusConclusion,
  postHoverFocusCheckRun,
  HOVER_FOCUS_REPORT_SCHEMA,
  HOVER_FOCUS_CHECK_RUN_NAME,
} from './hover-focus-report.js';
import type { OctokitLike } from './report.js';

function obs(
  routeName: string,
  targets: Array<{ dismissable: boolean; hoverable: boolean; persistent: boolean; via?: 'hover' | 'focus' }>,
  settled = true,
): HoverFocusObservation {
  return {
    routeName,
    facts: {
      routeLabel: routeName,
      settled,
      targets: targets.map((t, i) => ({
        sigHash: `h${i}`,
        via: t.via ?? 'hover',
        dismissable: t.dismissable,
        hoverable: t.hoverable,
        persistent: t.persistent,
      })),
    },
  };
}

const good = { dismissable: true, hoverable: true, persistent: true };

describe('hoverFocusConclusion — local CI signal', () => {
  it('failure when any page has a non-conforming hover/focus target', () => {
    expect(
      hoverFocusConclusion([
        obs('/a', [good]),
        obs('/b', [{ dismissable: true, hoverable: false, persistent: true }]),
      ]),
    ).toBe('failure');
  });
  it('success when every revealed target is dismissable, hoverable, and persistent', () => {
    expect(hoverFocusConclusion([obs('/a', [good, { ...good, via: 'focus' }])])).toBe('success');
  });
  it('neutral when nothing conclusive', () => {
    expect(hoverFocusConclusion([obs('/x', [], false)])).toBe('neutral');
    expect(hoverFocusConclusion([obs('/clean', [])])).toBe('neutral');
    expect(hoverFocusConclusion([])).toBe('neutral');
  });
});

describe('buildHoverFocusReport', () => {
  it('ships facts only under the versioned schema', () => {
    const report = buildHoverFocusReport([obs('/b', [good])], { sha: 'deadbeef', prNumber: 7 });
    expect(report.schema).toBe(HOVER_FOCUS_REPORT_SCHEMA);
    expect(report.pages[0]).toMatchObject({ routeName: '/b', criterion: '1.4.13' });
    expect(report.pages[0]).not.toHaveProperty('state'); // no verdict travels; backend judges
  });
});

describe('postHoverFocusCheckRun', () => {
  it('posts the check with its own name, a failing conclusion, and facts text', async () => {
    const create = vi.fn().mockResolvedValue({ data: { id: 1 } });
    const octokit = { rest: { checks: { create, update: vi.fn() }, issues: {} } } as unknown as OctokitLike;
    await postHoverFocusCheckRun(
      octokit,
      { owner: 'o', repo: 'r', sha: 'sha1' },
      [obs('/b', [{ dismissable: false, hoverable: true, persistent: true }])],
      { prNumber: 7 },
    );
    expect(create).toHaveBeenCalledTimes(1);
    const arg = create.mock.calls[0][0];
    expect(arg.name).toBe(HOVER_FOCUS_CHECK_RUN_NAME);
    expect(arg.conclusion).toBe('failure');
    expect(JSON.parse(arg.output.text).schema).toBe(HOVER_FOCUS_REPORT_SCHEMA);
  });

  it('posts a passing conclusion with a clean-page title', async () => {
    const create = vi.fn().mockResolvedValue({ data: { id: 1 } });
    const octokit = { rest: { checks: { create, update: vi.fn() }, issues: {} } } as unknown as OctokitLike;
    await postHoverFocusCheckRun(octokit, { owner: 'o', repo: 'r', sha: 'sha1' }, [obs('/b', [good])]);
    const arg = create.mock.calls[0][0];
    expect(arg.conclusion).toBe('success');
    expect(arg.output.title).toContain('1 page(s) checked');
  });
});
