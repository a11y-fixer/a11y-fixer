// Mint a license key for an installation.
//
// The key is minted through the ONE canonical signer (`@a11y-fixer/licensing`),
// the same function the offline CLI and the trial site use, so what we hand out
// is byte-identical to what the Action's `verifyLicenseKey` already accepts. The
// entitlement `tier` is stamped into the token for warranted installations (and
// omitted for free ones, keeping those tokens byte-identical to pre-tier keys).
// The Action stays free regardless of tier — see entitlement/tier.ts.
import { signLicense } from '@a11y-fixer/licensing';
import type { LicenseRecord } from '../db/store.js';
import type { Tier } from '../entitlement/tier.js';

/** Default validity window. Re-minted on expiry (see getOrCreateLicense). */
export const FREE_LICENSE_DAYS = 365;

export interface IssueLicenseOptions {
  /** Account login the key is minted for; becomes the license `sub`. */
  account: string;
  /** Installation the key belongs to. */
  installationId: number;
  /** PKCS#8 PEM of the Ed25519 signing key (LICENSE_SIGNING_KEY). */
  signingKeyPem: string;
  /** Entitlement tier to stamp into the token; defaults to `'free'`. */
  tier?: Tier;
  /** Validity window in days; defaults to FREE_LICENSE_DAYS. */
  days?: number;
  /** Issuance time; defaults to now. Injectable for tests. */
  now?: Date;
}

/** Back-compat alias — callers that don't care about tiers mint a free license. */
export type IssueFreeLicenseOptions = Omit<IssueLicenseOptions, 'tier'>;

/** Mints a license at the given tier and shapes it into a persistable LicenseRecord. */
export function issueLicense({
  account,
  installationId,
  signingKeyPem,
  tier = 'free',
  days = FREE_LICENSE_DAYS,
  now = new Date(),
}: IssueLicenseOptions): LicenseRecord {
  const { token, exp } = signLicense({ sub: account, days, pem: signingKeyPem, now, tier });
  return {
    installationId,
    sub: account,
    token,
    issuedAt: now.toISOString(),
    expiresAt: new Date(exp * 1000).toISOString(),
  };
}

/** Mints a free-tier license. Thin wrapper over {@link issueLicense}. */
export function issueFreeLicense(options: IssueFreeLicenseOptions): LicenseRecord {
  return issueLicense({ ...options, tier: 'free' });
}
