// Tests for the OAuth callback route shell: the reconciliation wiring above the
// unit-tested GitHub helpers (fetchViewer / fetchUserInstallations). The fix this
// guards is that a fresh install is linked without waiting for the `installation`
// webhook — the callback upserts each installation from GitHub's own view BEFORE
// linking the user, so a sign-in that races ahead of the webhook no longer hits a
// FK violation and leaves the user unlinked.
//
// protects=fresh-install reachability (upsert-before-link, no webhook dependency);
// fails_when=linking stops upserting installations first, stops iterating all
// reported installations, or links when no provider token is present; why_new=the
// callback's reconciliation changed on this branch; no_claim=does not exercise the
// real Supabase/GitHub calls (mocked) — fetchUserInstallations is covered by
// installations.test.ts.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { InstallationRecord } from '../../../src/db/store.js';

const { exchangeCodeForSession, upsertUser, upsertInstallation, linkUserInstallation, fetchViewer, fetchUserInstallations } =
  vi.hoisted(() => ({
    exchangeCodeForSession: vi.fn(),
    upsertUser: vi.fn(),
    upsertInstallation: vi.fn(),
    linkUserInstallation: vi.fn(),
    fetchViewer: vi.fn(),
    fetchUserInstallations: vi.fn(),
  }));

vi.mock('../../lib/env.js', () => ({ env: { appBaseUrl: () => 'https://app.example.com' } }));
vi.mock('../../lib/auth.js', () => ({
  supabaseServer: async () => ({ auth: { exchangeCodeForSession } }),
}));
vi.mock('../../lib/supabase.js', () => ({
  serviceRoleStore: () => ({ upsertUser, upsertInstallation, linkUserInstallation }),
}));
vi.mock('../../../src/auth/installations.js', () => ({ fetchViewer, fetchUserInstallations }));

import { GET } from './route.js';

const req = (url: string) => new Request(url);
const CALLBACK = 'https://app.example.com/auth/callback?code=abc';

const rec = (installationId: number, account: string, accountId: number): InstallationRecord => ({
  installationId,
  account,
  accountId,
  suspendedAt: null,
});

beforeEach(() => {
  vi.clearAllMocks();
  fetchViewer.mockResolvedValue({ githubLogin: 'octocat', githubUserId: 583231 });
});

describe('auth callback', () => {
  it('redirects with missing_code when no code is present', async () => {
    const res = await GET(req('https://app.example.com/auth/callback'));
    expect(res.status).toBe(307);
    expect(res.headers.get('location')).toBe('https://app.example.com/dashboard?error=missing_code');
    expect(exchangeCodeForSession).not.toHaveBeenCalled();
  });

  it('redirects with auth_failed when the exchange errors', async () => {
    exchangeCodeForSession.mockResolvedValue({ data: { user: null }, error: new Error('nope') });
    const res = await GET(req(CALLBACK));
    expect(res.headers.get('location')).toBe('https://app.example.com/dashboard?error=auth_failed');
    expect(upsertUser).not.toHaveBeenCalled();
  });

  it('upserts each installation BEFORE linking it, for every reported installation', async () => {
    exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { provider_token: 'gho_x' } },
      error: null,
    });
    fetchUserInstallations.mockResolvedValue([rec(1, 'octo-org', 100), rec(2, 'acme', 200)]);

    const order: string[] = [];
    upsertInstallation.mockImplementation((r: InstallationRecord) => {
      order.push(`upsert:${r.installationId}`);
      return Promise.resolve();
    });
    linkUserInstallation.mockImplementation((_u: string, id: number) => {
      order.push(`link:${id}`);
      return Promise.resolve();
    });

    const res = await GET(req(CALLBACK));

    expect(res.headers.get('location')).toBe('https://app.example.com/dashboard');
    expect(upsertUser).toHaveBeenCalledWith({ userId: 'u1', githubLogin: 'octocat', githubUserId: 583231 });
    expect(upsertInstallation).toHaveBeenCalledTimes(2);
    expect(linkUserInstallation.mock.calls).toEqual([
      ['u1', 1],
      ['u1', 2],
    ]);
    // Each installation is upserted before it is linked (FK satisfied).
    expect(order).toEqual(['upsert:1', 'link:1', 'upsert:2', 'link:2']);
  });

  it('does not reconcile when the session carries no provider token', async () => {
    exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { provider_token: null } },
      error: null,
    });
    const res = await GET(req(CALLBACK));
    expect(res.headers.get('location')).toBe('https://app.example.com/dashboard');
    expect(fetchUserInstallations).not.toHaveBeenCalled();
    expect(upsertInstallation).not.toHaveBeenCalled();
    expect(linkUserInstallation).not.toHaveBeenCalled();
  });

  it('never fails the login when one installation cannot be reconciled', async () => {
    exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { provider_token: 'gho_x' } },
      error: null,
    });
    fetchUserInstallations.mockResolvedValue([rec(1, 'octo-org', 100), rec(2, 'acme', 200)]);
    upsertInstallation.mockImplementation((r: InstallationRecord) =>
      r.installationId === 1 ? Promise.reject(new Error('transient')) : Promise.resolve(),
    );

    const res = await GET(req(CALLBACK));

    expect(res.headers.get('location')).toBe('https://app.example.com/dashboard');
    // The failing installation is skipped; the healthy one still links.
    expect(linkUserInstallation.mock.calls).toEqual([['u1', 2]]);
  });
});
