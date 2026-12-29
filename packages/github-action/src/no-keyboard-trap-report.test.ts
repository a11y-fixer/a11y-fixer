import { describe, it, expect, vi } from 'vitest';
import type { KeyboardTrapObservation } from '@a11y-fixer/core';
import {
  buildNoKeyboardTrapReport,
  noKeyboardTrapConclusion,
  postNoKeyboardTrapCheckRun,
  NO_KEYBOARD_TRAP_REPORT_SCHEMA,
  NO_KEYBOARD_TRAP_CHECK_RUN_NAME,
} from './no-keyboard-trap-report.js';
import type { OctokitLike } from './report.js';

function pass(routeName: string): KeyboardTrapObservation {
  return {
    routeName,
    facts: { routeLabel: routeName, settled: true, focusableCount: 3, confinement: null },
  };
}
function trap(routeName: string): KeyboardTrapObservation {
  return {
    routeName,
    facts: {
      routeLabel: routeName,
      settled: true,
      focusableCount: 4,
      confinement: { cycleSigHashes: ['a', 'b'], escapedByShiftTab: false, escapedByEscape: false },
    },
  };
}
function notEval(routeName: string): KeyboardTrapObservation {
  return {
    routeName,
    facts: { routeLabel: routeName, settled: false, focusableCount: 0, confinement: null },
  };
}

describe('noKeyboardTrapConclusion — local CI signal', () => {
  it('failure when any page traps keyboard focus', () => {
    expect(noKeyboardTrapConclusion([pass('/a'), trap('/b')])).toBe('failure');
  });
  it('success when all observed pages pass', () => {
    expect(noKeyboardTrapConclusion([pass('/a')])).toBe('success');
  });
  it('neutral when nothing conclusive', () => {
    expect(noKeyboardTrapConclusion([notEval('/x')])).toBe('neutral');
    expect(noKeyboardTrapConclusion([])).toBe('neutral');
  });
});

describe('buildNoKeyboardTrapReport', () => {
  it('ships facts only under the versioned schema', () => {
    const report = buildNoKeyboardTrapReport([trap('/b')], { sha: 'deadbeef', prNumber: 7 });
    expect(report.schema).toBe(NO_KEYBOARD_TRAP_REPORT_SCHEMA);
    expect(report.pages[0]).toMatchObject({ routeName: '/b', criterion: '2.1.2' });
    expect(report.pages[0]).not.toHaveProperty('state'); // no verdict travels; backend judges
  });
});

describe('postNoKeyboardTrapCheckRun', () => {
  it('posts the check with its own name, conclusion, and facts text', async () => {
    const create = vi.fn().mockResolvedValue({ data: { id: 1 } });
    const octokit = {
      rest: { checks: { create, update: vi.fn() }, issues: {} },
    } as unknown as OctokitLike;
    await postNoKeyboardTrapCheckRun(octokit, { owner: 'o', repo: 'r', sha: 'sha1' }, [trap('/b')], {
      prNumber: 7,
    });
    expect(create).toHaveBeenCalledTimes(1);
    const arg = create.mock.calls[0][0];
    expect(arg.name).toBe(NO_KEYBOARD_TRAP_CHECK_RUN_NAME);
    expect(arg.conclusion).toBe('failure');
    expect(JSON.parse(arg.output.text).schema).toBe(NO_KEYBOARD_TRAP_REPORT_SCHEMA);
  });
});
