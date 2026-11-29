import { describe, expect, it } from 'vitest';
import type { SubscriptionRecord } from '../db/store.js';
import { resolveTier, tierFromToken, WARRANTED_PLAN_IDS } from './tier.js';

const NOW = new Date('2026-06-01T00:00:00.000Z');
// A warranted plan id for the test; the real id lands in WARRANTED_PLAN_IDS when
// the Marketplace listing exists. We extend the set here so the truth table is
// meaningful regardless of what's shipped.
const WARRANTED_PLAN = 9001;
const FREE_PLAN = 1;

function sub(overrides: Partial<SubscriptionRecord> = {}): SubscriptionRecord {
  return {
    accountId: 100,
    account: 'acme',
    planId: WARRANTED_PLAN,
    planName: 'Warranted SLA',
    monthlyPriceInCents: 50000,
    unitCount: 1,
    onFreeTrial: false,
    freeTrialEndsOn: null,
    nextBillingDate: null,
    cancelledAt: null,
    ...overrides,
  };
}

describe('resolveTier', () => {
  // Register WARRANTED_PLAN as warranted for these cases (the real id lands in
  // the shipped set when the Marketplace listing exists), cleaning up after.
  function asWarranted<T>(fn: () => T): T {
    (WARRANTED_PLAN_IDS as Set<number>).add(WARRANTED_PLAN);
    try {
      return fn();
    } finally {
      (WARRANTED_PLAN_IDS as Set<number>).delete(WARRANTED_PLAN);
    }
  }

  it('no subscription → free', () => {
    expect(resolveTier(null, NOW)).toBe('free');
  });

  it('active warranted plan → warranted', () => {
    asWarranted(() => expect(resolveTier(sub(), NOW)).toBe('warranted'));
  });

  it('non-warranted plan → free', () => {
    asWarranted(() => expect(resolveTier(sub({ planId: FREE_PLAN }), NOW)).toBe('free'));
  });

  it('cancelled in the past → free', () => {
    asWarranted(() =>
      expect(resolveTier(sub({ cancelledAt: '2026-05-01T00:00:00.000Z' }), NOW)).toBe('free'),
    );
  });

  it('cancellation effective in the future → still warranted until it lands', () => {
    asWarranted(() =>
      expect(resolveTier(sub({ cancelledAt: '2026-07-01T00:00:00.000Z' }), NOW)).toBe('warranted'),
    );
  });

  it('lapsed free trial → free', () => {
    asWarranted(() =>
      expect(resolveTier(sub({ onFreeTrial: true, freeTrialEndsOn: '2026-05-01' }), NOW)).toBe('free'),
    );
  });

  it('active free trial on a warranted plan → warranted', () => {
    asWarranted(() =>
      expect(resolveTier(sub({ onFreeTrial: true, freeTrialEndsOn: '2026-07-01' }), NOW)).toBe('warranted'),
    );
  });
});

describe('tierFromToken', () => {
  function tokenWith(payload: Record<string, unknown>): string {
    return `${Buffer.from(JSON.stringify(payload)).toString('base64url')}.sig`;
  }

  it('reads a stamped warranted tier', () => {
    expect(tierFromToken(tokenWith({ v: 1, sub: 'a', exp: 1, tier: 'warranted' }))).toBe('warranted');
  });

  it('treats a missing tier as free', () => {
    expect(tierFromToken(tokenWith({ v: 1, sub: 'a', exp: 1 }))).toBe('free');
  });

  it('treats an undefined, empty, or unparseable token as free', () => {
    expect(tierFromToken(undefined)).toBe('free');
    expect(tierFromToken('')).toBe('free');
    expect(tierFromToken('@@@.sig')).toBe('free');
  });
});
