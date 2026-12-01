// protects=the token mint/revoke route's security wiring (#106): same-origin CSRF
// guard, session auth, show-once plaintext with hash-only storage, and
// owner-scoped revoke; fails_when=the same-origin guard or auth is removed, the
// plaintext is persisted, or revoke stops being owner-scoped; no_claim=does not
// test the dashboard page rendering.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hashToken } from '../../../src/auth/api-token.js';
import type { ApiTokenRecord } from '../../../src/db/store.js';

const h = vi.hoisted(() => ({
  getSignedInUser: vi.fn(),
  insertApiToken: vi.fn(),
  revokeApiToken: vi.fn(),
}));

vi.mock('../../lib/env.js', () => ({ env: { appBaseUrl: () => 'https://app.example.com' } }));
vi.mock('../../lib/auth.js', () => ({ getSignedInUser: h.getSignedInUser }));
vi.mock('../../lib/supabase.js', () => ({
  serviceRoleStore: () => ({ insertApiToken: h.insertApiToken, revokeApiToken: h.revokeApiToken }),
}));

import { POST } from './route.js';

function form(fields: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields)) f.set(k, v);
  return f;
}

function post(origin: string | null, body: FormData): Request {
  const headers = new Headers();
  if (origin) headers.set('origin', origin);
  return new Request('https://app.example.com/api/tokens', { method: 'POST', headers, body });
}

afterEach(() => vi.clearAllMocks());

describe('POST /api/tokens', () => {
  it('403 for a cross-origin request (CSRF guard)', async () => {
    const res = await POST(post('https://evil.test', form({ intent: 'create' })));
    expect(res.status).toBe(403);
    expect(h.insertApiToken).not.toHaveBeenCalled();
  });

  it('401 when not signed in', async () => {
    h.getSignedInUser.mockResolvedValue(null);
    const res = await POST(post('https://app.example.com', form({ intent: 'create' })));
    expect(res.status).toBe(401);
  });

  it('mints a token, shows the plaintext once, and stores only the hash', async () => {
    h.getSignedInUser.mockResolvedValue({ id: 'u1', githubToken: null });
    const res = await POST(post('https://app.example.com', form({ intent: 'create', name: 'My token' })));
    expect(res.status).toBe(200);
    const html = await res.text();

    const match = html.match(/a11y_pat_[A-Za-z0-9_-]+/);
    expect(match).not.toBeNull();
    const plaintext = match![0];

    expect(h.insertApiToken).toHaveBeenCalledTimes(1);
    const record = h.insertApiToken.mock.calls[0][0] as ApiTokenRecord;
    expect(record.userId).toBe('u1');
    expect(record.name).toBe('My token');
    // Only the hash is persisted; the plaintext never appears in the record.
    expect(record.tokenHash).toBe(hashToken(plaintext));
    expect(JSON.stringify(record)).not.toContain(plaintext);
  });

  it('defaults the name when blank', async () => {
    h.getSignedInUser.mockResolvedValue({ id: 'u1', githubToken: null });
    await POST(post('https://app.example.com', form({ intent: 'create' })));
    expect((h.insertApiToken.mock.calls[0][0] as ApiTokenRecord).name).toBe('MCP token');
  });

  it('revokes an owned token and redirects', async () => {
    h.getSignedInUser.mockResolvedValue({ id: 'u1', githubToken: null });
    const res = await POST(post('https://app.example.com', form({ intent: 'revoke', tokenId: 'tok-9' })));
    expect(res.status).toBe(303);
    expect(h.revokeApiToken).toHaveBeenCalledWith('tok-9', 'u1');
  });

  it('400 on revoke without a token id', async () => {
    h.getSignedInUser.mockResolvedValue({ id: 'u1', githubToken: null });
    const res = await POST(post('https://app.example.com', form({ intent: 'revoke' })));
    expect(res.status).toBe(400);
  });
});
