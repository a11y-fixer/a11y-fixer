// Server-side entitlement gate for warranted-tier surfaces.
//
// Resolves an installation's tier (installation → account → subscription →
// resolveTier) and answers "may this installation use the warranted-tier
// product?". Keep every warranted-only route behind this one helper so the
// ledger, approval queue, and the coming monitoring + remediation SLA surfaces
// all gate identically. The GitHub Action is unaffected — it stays free.
import type { Store } from '../db/store.js';
import { resolveTier, type Tier } from './tier.js';

/** The installation's current tier, resolved from its account's subscription. */
export async function installationTier(
  store: Store,
  installationId: number,
  now: Date = new Date(),
): Promise<Tier> {
  const installation = await store.getInstallation(installationId);
  if (!installation) return 'free';
  const subscription = await store.getSubscription(installation.accountId);
  return resolveTier(subscription, now);
}

/** True when the installation is entitled to the warranted (paid) SLA tier. */
export async function isWarranted(
  store: Store,
  installationId: number,
  now: Date = new Date(),
): Promise<boolean> {
  return (await installationTier(store, installationId, now)) === 'warranted';
}
