// Entitlement tier resolution.
//
// The warranted (paid) SLA tier is derived from the GitHub Marketplace
// `subscriptions` the webhook already records — there is no separate billing
// system. This module is the ONE place that decides "is this account warranted?"
// so the signed license token (minted in provision.ts) and the app-side route
// gate (requireWarrantedTier) never disagree.
//
// Open-core: the GitHub Action and all fixers/scanner stay free regardless of
// tier. The warranted tier gates app/backend capabilities (signed ledger,
// approval queue, future monitoring + remediation SLA), not the Action.
import type { SubscriptionRecord } from '../db/store.js';

/** The entitlement tiers. `free` is the default for every account. */
export type Tier = 'free' | 'warranted';

/**
 * Marketplace plan ids that map to the warranted SLA tier. Empty until the
 * Marketplace listing exists — fill in the real plan id(s) here (and only here)
 * when the paid plan is published. Until then every account resolves to `free`,
 * which is the correct, safe default.
 */
export const WARRANTED_PLAN_IDS: ReadonlySet<number> = new Set<number>([
  // e.g. 12345, // "Warranted SLA" Marketplace plan
]);

/** True when `planId` is one of the warranted-tier Marketplace plans. */
export function isWarrantedPlan(planId: number): boolean {
  return WARRANTED_PLAN_IDS.has(planId);
}

/**
 * Whether a recorded subscription is currently active:
 *   - not soft-cancelled (or cancelled with an effective date still in the
 *     future — the account keeps access until the period ends), and
 *   - not an expired free trial (a lapsed trial without purchase is treated as
 *     inactive; GitHub also sends a `cancelled` event in that case).
 */
export function isSubscriptionActive(sub: SubscriptionRecord, now: Date = new Date()): boolean {
  const nowMs = now.getTime();
  if (sub.cancelledAt != null && new Date(sub.cancelledAt).getTime() <= nowMs) {
    return false;
  }
  if (sub.onFreeTrial && sub.freeTrialEndsOn != null && new Date(sub.freeTrialEndsOn).getTime() <= nowMs) {
    return false;
  }
  return true;
}

/**
 * Read the tier a license token was minted with, without verifying its
 * signature. Used only to decide whether a stored token needs re-minting after
 * an entitlement change — a tampered or unparseable token simply reads as `free`
 * and triggers a harmless re-mint, so trust is not required here. A free-tier or
 * pre-tier token has no `tier` field and reads as `free`.
 */
export function tierFromToken(token: string | undefined): Tier {
  if (!token) return 'free';
  const payloadB64 = token.split('.')[0];
  if (!payloadB64) return 'free';
  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as { tier?: unknown };
    return payload.tier === 'warranted' ? 'warranted' : 'free';
  } catch {
    return 'free';
  }
}

/**
 * Resolve an account's tier from its subscription (or null if none recorded).
 * Returns `warranted` only for an active subscription on a warranted plan;
 * everything else — no subscription, cancelled, lapsed trial, or a non-warranted
 * plan — is `free`.
 */
export function resolveTier(subscription: SubscriptionRecord | null, now: Date = new Date()): Tier {
  if (!subscription) return 'free';
  if (!isWarrantedPlan(subscription.planId)) return 'free';
  if (!isSubscriptionActive(subscription, now)) return 'free';
  return 'warranted';
}
