import { describe, it, expect } from 'vitest';
import { canonicalizeHoverFocusFacts } from './hover-focus-facts.js';
import type { HoverFocusFacts, HoverTarget } from './hover-focus-facts.js';

const target = (over: Partial<HoverTarget> = {}): HoverTarget => ({
  sigHash: 'h',
  via: 'hover',
  dismissable: true,
  hoverable: true,
  persistent: true,
  ...over,
});

describe('canonicalizeHoverFocusFacts (A5 determinism)', () => {
  it('sorts targets by a stable key so observation order cannot perturb the hash', () => {
    const a: HoverFocusFacts = {
      routeLabel: '/app',
      settled: true,
      targets: [target({ sigHash: 'z' }), target({ sigHash: 'a' }), target({ sigHash: 'm', via: 'focus' })],
    };
    const b: HoverFocusFacts = {
      routeLabel: '/app',
      settled: true,
      targets: [target({ sigHash: 'a' }), target({ sigHash: 'm', via: 'focus' }), target({ sigHash: 'z' })],
    };
    expect(JSON.stringify(canonicalizeHoverFocusFacts(a))).toBe(JSON.stringify(canonicalizeHoverFocusFacts(b)));
  });

  it('does not mutate the input', () => {
    const f: HoverFocusFacts = { routeLabel: '/app', settled: true, targets: [target({ sigHash: 'z' }), target({ sigHash: 'a' })] };
    canonicalizeHoverFocusFacts(f);
    expect(f.targets[0].sigHash).toBe('z');
  });
});
