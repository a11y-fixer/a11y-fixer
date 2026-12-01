// protects=the API-token auth helper (#106): token format, stable hashing,
// bearer parsing, and the authenticate resolver's reject rules (missing,
// malformed, unknown, revoked, expired) + last-used touch; fails_when=any reject
// branch is removed or inverted, or the hash stops being stable; no_claim=does
// not exercise the HTTP routes (see the route tests).
import { describe, it, expect } from 'vitest';
import { MemoryStore } from '../db/memory-store.js';
import { mintToken, hashToken, parseBearer, authenticateApiRequest, TOKEN_PREFIX } from './api-token.js';

describe('mintToken / hashToken', () => {
  it('mints a prefixed token whose hash is the sha256 of the plaintext', () => {
    const t = mintToken();
    expect(t.plaintext.startsWith(TOKEN_PREFIX)).toBe(true);
    expect(t.prefix).toBe(t.plaintext.slice(0, TOKEN_PREFIX.length + 4));
    expect(t.hash).toBe(hashToken(t.plaintext));
    expect(t.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('mints distinct tokens', () => {
    expect(mintToken().plaintext).not.toBe(mintToken().plaintext);
  });

  it('hashes stably', () => {
    expect(hashToken('a11y_pat_abc')).toBe(hashToken('a11y_pat_abc'));
  });
});

describe('parseBearer', () => {
  it('returns null for missing / non-Bearer / unprefixed values', () => {
    expect(parseBearer(null)).toBeNull();
    expect(parseBearer('Basic xyz')).toBeNull();
    expect(parseBearer('Bearer not-ours')).toBeNull();
  });

  it('extracts a well-formed bearer token', () => {
    expect(parseBearer('Bearer a11y_pat_abc')).toBe('a11y_pat_abc');
  });
});

async function seedToken(store: MemoryStore, over: Partial<Parameters<MemoryStore['insertApiToken']>[0]> = {}) {
  const minted = mintToken();
  await store.insertApiToken({
    id: 'tok-1',
    userId: 'user-1',
    name: 't',
    tokenPrefix: minted.prefix,
    tokenHash: minted.hash,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    expiresAt: null,
    revokedAt: null,
    ...over,
  });
  return minted;
}

describe('authenticateApiRequest', () => {
  it('rejects a missing or malformed header', async () => {
    const store = new MemoryStore();
    expect(await authenticateApiRequest(store, null)).toBeNull();
    expect(await authenticateApiRequest(store, 'Bearer nope')).toBeNull();
  });

  it('rejects an unknown token', async () => {
    const store = new MemoryStore();
    await seedToken(store);
    expect(await authenticateApiRequest(store, 'Bearer a11y_pat_unknown')).toBeNull();
  });

  it('resolves a valid token to its user and records last-used', async () => {
    const store = new MemoryStore();
    const minted = await seedToken(store);
    const result = await authenticateApiRequest(store, `Bearer ${minted.plaintext}`);
    expect(result).toEqual({ userId: 'user-1' });
    const [stored] = await store.listApiTokensForUser('user-1');
    expect(stored.lastUsedAt).not.toBeNull();
  });

  it('rejects a revoked token', async () => {
    const store = new MemoryStore();
    const minted = await seedToken(store, { revokedAt: new Date().toISOString() });
    expect(await authenticateApiRequest(store, `Bearer ${minted.plaintext}`)).toBeNull();
  });

  it('rejects an expired token', async () => {
    const store = new MemoryStore();
    const minted = await seedToken(store, { expiresAt: '2000-01-01T00:00:00.000Z' });
    expect(await authenticateApiRequest(store, `Bearer ${minted.plaintext}`)).toBeNull();
  });

  it('accepts a not-yet-expired token', async () => {
    const store = new MemoryStore();
    const minted = await seedToken(store, { expiresAt: '2999-01-01T00:00:00.000Z' });
    expect(await authenticateApiRequest(store, `Bearer ${minted.plaintext}`)).toEqual({ userId: 'user-1' });
  });
});

describe('MemoryStore api token methods', () => {
  it('lists newest first and revokes only the owner’s token', async () => {
    const store = new MemoryStore();
    await seedToken(store, { id: 'a', createdAt: '2026-01-01T00:00:00.000Z' });
    await seedToken(store, { id: 'b', createdAt: '2026-02-01T00:00:00.000Z', tokenHash: hashToken('a11y_pat_b') });
    const list = await store.listApiTokensForUser('user-1');
    expect(list.map(t => t.id)).toEqual(['b', 'a']);

    await store.revokeApiToken('a', 'someone-else');
    expect((await store.listApiTokensForUser('user-1')).find(t => t.id === 'a')?.revokedAt).toBeNull();

    await store.revokeApiToken('a', 'user-1');
    expect((await store.listApiTokensForUser('user-1')).find(t => t.id === 'a')?.revokedAt).not.toBeNull();
  });
});
