import { describe, it, expect } from 'vitest';
import {
  detectConfinedCycle,
  buildKeyboardTrapFacts,
  type RawKeyboardTrapObservation,
} from './no-keyboard-trap-observe-logic.js';
import { hashText } from './no-keyboard-trap-facts.js';

function raw(over: Partial<RawKeyboardTrapObservation> = {}): RawKeyboardTrapObservation {
  return {
    routePath: '/app',
    settled: true,
    focusableSigs: ['a', 'b', 'c'],
    visitedSigs: ['a', 'b', 'c'],
    shiftTabEscaped: false,
    escapeKeyEscaped: false,
    ...over,
  };
}

describe('detectConfinedCycle', () => {
  it('returns null when the walk reached every focusable', () => {
    expect(detectConfinedCycle(['a', 'b', 'c', 'a'], ['a', 'b', 'c'])).toBeNull();
  });

  it('returns null when there are no focusables', () => {
    expect(detectConfinedCycle([], [])).toBeNull();
  });

  it('returns null when the walk visited a subset but never cycled (merely cut short)', () => {
    expect(detectConfinedCycle(['a', 'b'], ['a', 'b', 'c', 'd'])).toBeNull();
  });

  it('returns the confined subset when the walk cycled while focusables remained unreached', () => {
    // Focus bounced between a and b forever; c and d never reached.
    expect(detectConfinedCycle(['a', 'b', 'a', 'b'], ['a', 'b', 'c', 'd'])).toEqual(['a', 'b']);
  });
});

describe('buildKeyboardTrapFacts', () => {
  it('clean full traversal → null confinement', () => {
    const f = buildKeyboardTrapFacts(raw({ visitedSigs: ['a', 'b', 'c', 'a'] }));
    expect(f.confinement).toBeNull();
    expect(f.focusableCount).toBe(3);
    expect(f.settled).toBe(true);
  });

  it('unsettled run never reports confinement', () => {
    const f = buildKeyboardTrapFacts(raw({ settled: false, visitedSigs: ['a', 'b', 'a'] }));
    expect(f.confinement).toBeNull();
  });

  it('confined cycle → confinement with hashed subset sigs and escape flags carried through', () => {
    const f = buildKeyboardTrapFacts(
      raw({
        focusableSigs: ['a', 'b', 'c', 'd'],
        visitedSigs: ['a', 'b', 'a', 'b'],
        shiftTabEscaped: false,
        escapeKeyEscaped: true,
      }),
    );
    expect(f.confinement).not.toBeNull();
    expect(f.confinement?.cycleSigHashes.sort()).toEqual([hashText('a'), hashText('b')].sort());
    expect(f.confinement?.escapedByShiftTab).toBe(false);
    expect(f.confinement?.escapedByEscape).toBe(true);
  });

  it('redacts the route label', () => {
    const f = buildKeyboardTrapFacts(raw({ routePath: '/orders/8821?x=1' }));
    expect(f.routeLabel).toBe('/orders/:param');
  });
});
