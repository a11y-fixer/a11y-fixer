import { describe, it, expect } from 'vitest';
import {
  countFocusOrderRegressions,
  canonicalizeFocusOrderFacts,
  verticalCenter,
  FOCUS_ORDER_BAND,
  type FocusOrderTarget,
  type FocusOrderFacts,
} from './focus-order-facts.js';

const at = (y: number, over: Partial<FocusOrderTarget> = {}): FocusOrderTarget => ({
  sigHash: 'h',
  x: 0,
  y,
  width: 100,
  height: 20,
  ...over,
});

describe('verticalCenter', () => {
  it('is the box midpoint', () => {
    expect(verticalCenter(at(100))).toBe(110);
  });
});

describe('countFocusOrderRegressions', () => {
  it('is 0 for a monotonic top-to-bottom order', () => {
    expect(countFocusOrderRegressions([at(0), at(100), at(200)], FOCUS_ORDER_BAND)).toBe(0);
  });

  it('counts a clear vertical back-jump (focus moves up the page)', () => {
    expect(countFocusOrderRegressions([at(0), at(300), at(100)], FOCUS_ORDER_BAND)).toBe(1);
  });

  it('ignores within-band wobble (same visual row)', () => {
    // all three within FOCUS_ORDER_BAND of each other — not a regression
    expect(countFocusOrderRegressions([at(0), at(10), at(5)], FOCUS_ORDER_BAND)).toBe(0);
  });

  it('does not count horizontal (left/right) reordering', () => {
    // same y, varying x — reading order ambiguous, never flagged
    const row = [at(0, { x: 300 }), at(0, { x: 0 }), at(0, { x: 150 })];
    expect(countFocusOrderRegressions(row, FOCUS_ORDER_BAND)).toBe(0);
  });
});

describe('canonicalizeFocusOrderFacts', () => {
  const facts = (targets: FocusOrderTarget[]): FocusOrderFacts => ({
    routeLabel: '/app',
    settled: true,
    targets,
  });

  it('rounds coordinates to integer px (A5 determinism)', () => {
    const out = canonicalizeFocusOrderFacts(facts([at(10.4, { x: 5.6, width: 99.9, height: 20.2 })]));
    expect(out.targets[0]).toEqual({ sigHash: 'h', x: 6, y: 10, width: 100, height: 20 });
  });

  it('PRESERVES tab order (unlike the 2.4.7 twin — order is the signal)', () => {
    const forward = facts([at(0, { sigHash: 'a' }), at(100, { sigHash: 'b' })]);
    const reversed = facts([at(100, { sigHash: 'b' }), at(0, { sigHash: 'a' })]);
    expect(JSON.stringify(canonicalizeFocusOrderFacts(forward))).not.toBe(
      JSON.stringify(canonicalizeFocusOrderFacts(reversed)),
    );
    // and it is a faithful identity on already-integer order
    expect(canonicalizeFocusOrderFacts(forward).targets.map(t => t.sigHash)).toEqual(['a', 'b']);
  });
});
