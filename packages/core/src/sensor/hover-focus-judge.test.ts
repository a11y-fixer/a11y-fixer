import { describe, it, expect } from 'vitest';
import { judgeHoverFocus } from './hover-focus-judge.js';
import type { HoverFocusFacts, HoverTarget } from './hover-focus-facts.js';

function facts(over: Partial<HoverFocusFacts> = {}): HoverFocusFacts {
  return { routeLabel: '/app', settled: true, targets: [], ...over };
}
const target = (over: Partial<HoverTarget> = {}): HoverTarget => ({
  sigHash: 'h',
  via: 'hover',
  dismissable: true,
  hoverable: true,
  persistent: true,
  ...over,
});

describe('judgeHoverFocus', () => {
  it('not-evaluated when the pass never settled', () => {
    expect(judgeHoverFocus(facts({ settled: false, targets: [target()] }))).toBe('not-evaluated');
  });

  it('not-evaluated when no trigger revealed hover/focus content', () => {
    expect(judgeHoverFocus(facts({ targets: [] }))).toBe('not-evaluated');
  });

  it('pass when every revealed-content trigger satisfies all three properties', () => {
    expect(
      judgeHoverFocus(facts({ targets: [target({ sigHash: 'a' }), target({ sigHash: 'b', via: 'focus' })] })),
    ).toBe('pass');
  });

  it('fail when a trigger is not dismissable', () => {
    expect(judgeHoverFocus(facts({ targets: [target(), target({ sigHash: 'b', dismissable: false })] }))).toBe('fail');
  });

  it('fail when a trigger is not hoverable', () => {
    expect(judgeHoverFocus(facts({ targets: [target({ hoverable: false })] }))).toBe('fail');
  });

  it('fail when a trigger is not persistent', () => {
    expect(judgeHoverFocus(facts({ targets: [target({ persistent: false })] }))).toBe('fail');
  });
});
