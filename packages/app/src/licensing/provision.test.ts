import { describe, expect, it } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { MemoryStore } from '../db/memory-store.js';
import { getOrCreateInstallationLicense, RENEW_WITHIN_DAYS } from './provision.js';
import { tierFromToken, WARRANTED_PLAN_IDS } from '../entitlement/tier.js';
import type { SubscriptionRecord } from '../db/store.js';

const { privateKey: signingKeyPem } = generateKeyPairSync('ed25519', {
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  publicKeyEncoding: { type: 'spki', format: 'pem' },
});

const DAY_MS = 86_400_000;

describe('getOrCreateInstallationLicense', () => {
  it('mints and persists a license when none exists', async () => {
    const store = new MemoryStore();
    const rec = await getOrCreateInstallationLicense(store, { installationId: 7, account: 'acme', signingKeyPem });
    expect(rec.installationId).toBe(7);
    expect(rec.sub).toBe('acme');
    expect(await store.getLicense(7)).toEqual(rec);
  });

  it('returns the stored key unchanged while it is still valid', async () => {
    const store = new MemoryStore();
    const first = await getOrCreateInstallationLicense(store, { installationId: 7, account: 'acme', signingKeyPem });
    const second = await getOrCreateInstallationLicense(store, { installationId: 7, account: 'acme', signingKeyPem });
    expect(second.token).toBe(first.token);
  });

  it('re-mints when the stored key is within the renewal window', async () => {
    const store = new MemoryStore();
    const now = new Date('2026-01-01T00:00:00.000Z');
    const first = await getOrCreateInstallationLicense(store, { installationId: 7, account: 'acme', signingKeyPem, now });

    const nearExpiry = new Date(new Date(first.expiresAt).getTime() - (RENEW_WITHIN_DAYS - 1) * DAY_MS);
    const renewed = await getOrCreateInstallationLicense(store, {
      installationId: 7,
      account: 'acme',
      signingKeyPem,
      now: nearExpiry,
    });

    expect(renewed.token).not.toBe(first.token);
    expect(renewed.issuedAt).toBe(nearExpiry.toISOString());
    expect(await store.getLicense(7)).toEqual(renewed);
  });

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

  it('mints a warranted token for a warranted installation, and re-mints to free when the subscription lapses', async () => {
    const store = new MemoryStore();
    await store.upsertInstallation({ installationId: 7, account: 'acme', accountId: 100, suspendedAt: null });
    await store.upsertSubscription(warrantedSub(100));
    (WARRANTED_PLAN_IDS as Set<number>).add(WARRANTED_PLAN);
    try {
      const warranted = await getOrCreateInstallationLicense(store, { installationId: 7, account: 'acme', signingKeyPem });
      expect(tierFromToken(warranted.token)).toBe('warranted');

      // Cancel the subscription: the stored token is nowhere near expiry, but its
      // stamped tier no longer matches the resolved (free) tier, so it re-mints.
      await store.cancelSubscription(100, '2000-01-01T00:00:00.000Z');
      const downgraded = await getOrCreateInstallationLicense(store, { installationId: 7, account: 'acme', signingKeyPem });
      expect(tierFromToken(downgraded.token)).toBe('free');
      expect(downgraded.token).not.toBe(warranted.token);
    } finally {
      (WARRANTED_PLAN_IDS as Set<number>).delete(WARRANTED_PLAN);
    }
  });
});
