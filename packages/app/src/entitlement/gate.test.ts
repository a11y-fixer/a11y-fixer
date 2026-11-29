import { describe, expect, it } from 'vitest';
import { MemoryStore } from '../db/memory-store.js';
import type { SubscriptionRecord } from '../db/store.js';
import { installationTier, isWarranted } from './gate.js';
import { WARRANTED_PLAN_IDS } from './tier.js';

const WARRANTED_PLAN = 9001;

function warrantedSub(accountId: number): SubscriptionRecord {
  return {
    accountId,
    account: 'acme',
    planId: WARRANTED_PLAN,
    planName: 'Warranted SLA',
    monthlyPriceInCents: 50000,
    unitCount: 1,
    onFreeTrial: false,
    freeTrialEndsOn: null,
    nextBillingDate: null,
    cancelledAt: null,
  };
}

async function seed(store: MemoryStore, accountId = 100, installationId = 7) {
  await store.upsertInstallation({ installationId, account: 'acme', accountId, suspendedAt: null });
}

describe('installationTier / isWarranted', () => {
  it('free when the installation has no subscription', async () => {
    const store = new MemoryStore();
    await seed(store);
    expect(await installationTier(store, 7)).toBe('free');
    expect(await isWarranted(store, 7)).toBe(false);
  });

  it('free when the installation record is missing entirely', async () => {
    const store = new MemoryStore();
    expect(await installationTier(store, 404)).toBe('free');
  });

  it('warranted when the account has an active warranted subscription', async () => {
    const store = new MemoryStore();
    await seed(store, 100, 7);
    await store.upsertSubscription(warrantedSub(100));
    (WARRANTED_PLAN_IDS as Set<number>).add(WARRANTED_PLAN);
    try {
      expect(await installationTier(store, 7)).toBe('warranted');
      expect(await isWarranted(store, 7)).toBe(true);
    } finally {
      (WARRANTED_PLAN_IDS as Set<number>).delete(WARRANTED_PLAN);
    }
  });

  it('free once the subscription is cancelled', async () => {
    const store = new MemoryStore();
    await seed(store, 100, 7);
    await store.upsertSubscription(warrantedSub(100));
    await store.cancelSubscription(100, '2000-01-01T00:00:00.000Z');
    (WARRANTED_PLAN_IDS as Set<number>).add(WARRANTED_PLAN);
    try {
      expect(await isWarranted(store, 7)).toBe(false);
    } finally {
      (WARRANTED_PLAN_IDS as Set<number>).delete(WARRANTED_PLAN);
    }
  });
});
