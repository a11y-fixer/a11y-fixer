// Personal access tokens for machine clients (the MCP server, #106).
//
// The machine-to-machine parallel to `getSignedInUser`: it authenticates a
// request by its `Authorization: Bearer` header instead of a session cookie, and
// is NOT same-origin guarded (there is no browser, no CSRF surface). The token
// resolves to its owning user; the caller then applies the SAME installation
// visibility (`authorizeInstallationView`) a dashboard read would. Only a
// SHA-256 hash of the token is ever stored.
import { createHash, randomBytes } from 'node:crypto';
import type { Store } from '../db/store.js';

/** The user-visible prefix on every token, so a leak is greppable/attributable. */
export const TOKEN_PREFIX = 'a11y_pat_';
/** How many leading characters of the plaintext we keep for display. */
const DISPLAY_PREFIX_LEN = TOKEN_PREFIX.length + 4;

export interface MintedToken {
  /** The full plaintext — shown to the user ONCE, never persisted. */
  plaintext: string;
  /** SHA-256 hex of the plaintext — the stored lookup key. */
  hash: string;
  /** Leading characters of the plaintext, for later display. */
  prefix: string;
}

/** Mint a new random token. */
export function mintToken(): MintedToken {
  const plaintext = TOKEN_PREFIX + randomBytes(32).toString('base64url');
  return { plaintext, hash: hashToken(plaintext), prefix: plaintext.slice(0, DISPLAY_PREFIX_LEN) };
}

/** SHA-256 hex of a plaintext token. Stable; the authentication lookup key. */
export function hashToken(plaintext: string): string {
  return createHash('sha256').update(plaintext).digest('hex');
}

/**
 * Extract a well-formed bearer token from an `Authorization` header, or null.
 * Rejects a missing header, a non-Bearer scheme, and a value lacking our prefix.
 */
export function parseBearer(header: string | null): string | null {
  if (!header || !header.startsWith('Bearer ')) return null;
  const token = header.slice('Bearer '.length).trim();
  return token.startsWith(TOKEN_PREFIX) ? token : null;
}

/**
 * Resolve an API request to its owning user, or null when the token is missing,
 * malformed, unknown, revoked, or expired. On success records `last_used_at`.
 * Pure but for the injected `store` + `now` — unit-testable with a MemoryStore.
 */
export async function authenticateApiRequest(
  store: Store,
  authHeader: string | null,
  now: () => Date = () => new Date(),
): Promise<{ userId: string } | null> {
  const raw = parseBearer(authHeader);
  if (!raw) return null;

  const record = await store.findApiTokenByHash(hashToken(raw));
  if (!record || record.revokedAt) return null;
  if (record.expiresAt && new Date(record.expiresAt).getTime() <= now().getTime()) return null;

  await store.touchApiTokenLastUsed(record.id, now().toISOString());
  return { userId: record.userId };
}
