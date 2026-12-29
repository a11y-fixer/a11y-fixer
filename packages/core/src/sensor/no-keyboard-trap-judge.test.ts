import { describe, it, expect } from 'vitest';
import { judgeKeyboardTrap } from './no-keyboard-trap-judge.js';
import type { KeyboardTrapFacts, KeyboardTrapConfinement } from './no-keyboard-trap-facts.js';

function facts(over: Partial<KeyboardTrapFacts> = {}): KeyboardTrapFacts {
  return { routeLabel: '/app', settled: true, focusableCount: 3, confinement: null, ...over };
}
const confined = (over: Partial<KeyboardTrapConfinement> = {}): KeyboardTrapConfinement => ({
  cycleSigHashes: ['a', 'b'],
  escapedByShiftTab: false,
  escapedByEscape: false,
  ...over,
});

describe('judgeKeyboardTrap', () => {
  it('not-evaluated when the pass never settled', () => {
    expect(judgeKeyboardTrap(facts({ settled: false, confinement: confined() }))).toBe(
      'not-evaluated',
    );
  });

  it('not-evaluated when there were no focusable elements', () => {
    expect(judgeKeyboardTrap(facts({ focusableCount: 0 }))).toBe('not-evaluated');
  });

  it('pass when focus traversed cleanly (no confinement)', () => {
    expect(judgeKeyboardTrap(facts({ confinement: null }))).toBe('pass');
  });

  it('pass when confined but Shift+Tab escaped the subset', () => {
    expect(judgeKeyboardTrap(facts({ confinement: confined({ escapedByShiftTab: true }) }))).toBe(
      'pass',
    );
  });

  it('pass when confined but Escape escaped the subset', () => {
    expect(judgeKeyboardTrap(facts({ confinement: confined({ escapedByEscape: true }) }))).toBe(
      'pass',
    );
  });

  it('fail when confined and neither Shift+Tab nor Escape escaped', () => {
    expect(judgeKeyboardTrap(facts({ confinement: confined() }))).toBe('fail');
  });
});
