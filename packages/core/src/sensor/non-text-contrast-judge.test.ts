import { describe, it, expect } from 'vitest';
import { judgeNonTextContrast } from './non-text-contrast-judge.js';
import type { NonTextContrastFacts, NonTextTarget } from './non-text-contrast-facts.js';

function target(meets: boolean): NonTextTarget {
  return { sigHash: 'h', kind: 'control', ratio: meets ? 4.5 : 2, meets };
}

function facts(partial: Partial<NonTextContrastFacts> = {}): NonTextContrastFacts {
  return { routeLabel: '/app', settled: true, targets: [target(true)], ...partial };
}

describe('judgeNonTextContrast', () => {
  it('not-evaluated when unsettled', () => {
    expect(judgeNonTextContrast(facts({ settled: false }))).toBe('not-evaluated');
  });

  it('not-evaluated when there were no measurable elements', () => {
    expect(judgeNonTextContrast(facts({ targets: [] }))).toBe('not-evaluated');
  });

  it('fail when any measured element is below 3:1', () => {
    expect(judgeNonTextContrast(facts({ targets: [target(true), target(false)] }))).toBe('fail');
  });

  it('pass when every measured element clears 3:1', () => {
    expect(judgeNonTextContrast(facts({ targets: [target(true), target(true)] }))).toBe('pass');
  });
});
