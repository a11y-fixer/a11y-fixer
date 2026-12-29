import { describe, it, expect } from 'vitest';
import { judgeFocusOrder, type FocusOrderObservation } from './focus-order-judge.js';
import type { FocusOrderTarget, FocusOrderFacts } from './focus-order-facts.js';

const at = (y: number, x = 0): FocusOrderTarget => ({ sigHash: 'h', x, y, width: 100, height: 20 });

function facts(over: Partial<FocusOrderFacts> = {}): FocusOrderFacts {
  return { routeLabel: '/app', settled: true, targets: [at(0), at(100)], ...over };
}

const verdict = (f: FocusOrderFacts): FocusOrderObservation => judgeFocusOrder(f);

describe('judgeFocusOrder', () => {
  it('not-evaluated when the pass never settled', () => {
    expect(verdict(facts({ settled: false }))).toBe('not-evaluated');
  });

  it('not-evaluated when fewer than two focusables were reached', () => {
    expect(verdict(facts({ targets: [at(0)] }))).toBe('not-evaluated');
  });

  it('pass for a monotonic top-to-bottom order', () => {
    expect(verdict(facts({ targets: [at(0), at(100), at(200)] }))).toBe('pass');
  });

  it('pass when reordering is purely horizontal (same visual row)', () => {
    expect(verdict(facts({ targets: [at(0, 300), at(0, 0), at(0, 150)] }))).toBe('pass');
  });

  it('fail on a short page with one clear vertical back-jump (0.5 > tolerance)', () => {
    expect(verdict(facts({ targets: [at(0), at(300), at(100)] }))).toBe('fail');
  });

  it('pass when a single stray back-jump is below tolerance on a long page', () => {
    const t = [at(0), at(100), at(200), at(300), at(50), at(400), at(500), at(600)];
    // 1 regression / 7 transitions ≈ 0.143 ≤ 0.15
    expect(verdict(facts({ targets: t }))).toBe('pass');
  });
});
