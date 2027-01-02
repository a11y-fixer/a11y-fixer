import { describe, it, expect } from 'vitest';
import { buildHoverTarget, buildHoverFocusFacts } from './hover-focus-observe-logic.js';
import { hashText } from './hover-focus-facts.js';

const raw = (over: Partial<Parameters<typeof buildHoverTarget>[0]> = {}) => ({
  sig: 'BUTTON||Help|title|',
  via: 'hover' as const,
  revealed: true,
  dismissable: true,
  hoverable: true,
  persistent: true,
  ...over,
});

describe('buildHoverTarget', () => {
  it('hashes the signature (no raw text) and records the three properties', () => {
    const t = buildHoverTarget(raw({ dismissable: false }));
    expect(t).not.toBeNull();
    expect(t!.sigHash).toBe(hashText('BUTTON||Help|title|'));
    expect(t!.sigHash).not.toContain('Help'); // identity is hashed, never verbatim
    expect(t!.via).toBe('hover');
    expect(t!.dismissable).toBe(false);
    expect(t!.hoverable).toBe(true);
    expect(t!.persistent).toBe(true);
  });

  it('returns null for a trigger that revealed nothing (out of scope for 1.4.13)', () => {
    expect(buildHoverTarget(raw({ revealed: false }))).toBeNull();
  });
});

describe('buildHoverFocusFacts', () => {
  it('redacts the route label and keeps only revealing triggers', () => {
    const f = buildHoverFocusFacts({
      routePath: '/orders/8821?x=1',
      candidatesFound: 3,
      anyProbed: true,
      targets: [raw(), raw({ revealed: false }), raw({ via: 'focus', sig: 'A|||Info|' })],
    });
    expect(f.routeLabel).toBe('/orders/:param');
    expect(f.targets).toHaveLength(2);
    expect(f.settled).toBe(true);
  });

  it('not settled when no candidate was found', () => {
    const f = buildHoverFocusFacts({ routePath: '/app', candidatesFound: 0, anyProbed: false, targets: [] });
    expect(f.settled).toBe(false);
  });

  it('not settled when candidates existed but none was probed', () => {
    const f = buildHoverFocusFacts({ routePath: '/app', candidatesFound: 4, anyProbed: false, targets: [] });
    expect(f.settled).toBe(false);
  });
});
