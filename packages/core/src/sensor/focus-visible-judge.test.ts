import { describe, it, expect } from 'vitest';
import { judgeFocusVisible } from './focus-visible-judge.js';
import type { FocusVisibleFacts, FocusTarget } from './focus-visible-facts.js';

function facts(over: Partial<FocusVisibleFacts> = {}): FocusVisibleFacts {
  return { routeLabel: '/app', settled: true, targets: [], ...over };
}
const target = (hasIndicator: boolean, sigHash = 'h'): FocusTarget => ({ sigHash, hasIndicator });

describe('judgeFocusVisible', () => {
  it('not-evaluated when the pass never settled', () => {
    expect(judgeFocusVisible(facts({ settled: false, targets: [target(true)] }))).toBe('not-evaluated');
  });

  it('not-evaluated when there were no focusable elements', () => {
    expect(judgeFocusVisible(facts({ targets: [] }))).toBe('not-evaluated');
  });

  it('pass when every focusable element showed a visible indicator', () => {
    expect(judgeFocusVisible(facts({ targets: [target(true, 'a'), target(true, 'b')] }))).toBe('pass');
  });

  it('fail when any focusable element showed no indicator', () => {
    expect(judgeFocusVisible(facts({ targets: [target(true, 'a'), target(false, 'b')] }))).toBe('fail');
  });
});
