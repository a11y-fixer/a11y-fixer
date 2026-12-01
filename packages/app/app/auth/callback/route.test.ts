// Tests for the OAuth callback route shell: it delegates the GitHub reconcile to
// reconcileUserInstallations (unit-tested in installations.test.ts) only when a
// fresh provider token is present, and redirects to a same-site destination
// (default /dashboard, or a safe `redirect` param — the recovery path a
// not-yet-linked operator is sent back through).
//
// protects=the callback's reconcile gating (token present/absent) and the
// open-redirect-safe destination threading; fails_when=the route reconciles
// without a provider token, stops reconciling with one, or honors an unsafe
// redirect target; why_new=the callback delegates to a shared helper and threads a
// redirect on this branch; no_claim=does not re-test the reconcile's upsert-before-
// link ordering (installations.test.ts) or the real Supabase/GitHub calls (mocked).
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { exchangeCodeForSession, reconcileUserInstallations, serviceRoleStore } = vi.hoisted(() => ({
  exchangeCodeForSession: vi.fn(),
  reconcileUserInstallations: vi.fn(),
  serviceRoleStore: vi.fn(() => ({ __store: true })),
}));

vi.mock('../../lib/env.js', () => ({ env: { appBaseUrl: () => 'https://app.example.com' } }));
vi.mock('../../lib/auth.js', () => ({
  supabaseServer: async () => ({ auth: { exchangeCodeForSession } }),
}));
vi.mock('../../lib/supabase.js', () => ({ serviceRoleStore }));
vi.mock('../../../src/auth/installations.js', () => ({ reconcileUserInstallations }));

import { GET } from './route.js';

const req = (url: string) => new Request(url);
const CALLBACK = 'https://app.example.com/auth/callback?code=abc';

beforeEach(() => {
  vi.clearAllMocks();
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
    expect(reconcileUserInstallations).not.toHaveBeenCalled();
  });

  it('reconciles with the store, user id and provider token, then redirects to /dashboard', async () => {
    exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { provider_token: 'gho_x' } },
      error: null,
    });
    const res = await GET(req(CALLBACK));
    expect(reconcileUserInstallations).toHaveBeenCalledWith({ __store: true }, 'u1', 'gho_x', fetch);
    expect(res.headers.get('location')).toBe('https://app.example.com/dashboard');
  });

  it('does not reconcile when the session carries no provider token', async () => {
    exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { provider_token: null } },
      error: null,
    });
    const res = await GET(req(CALLBACK));
    expect(res.headers.get('location')).toBe('https://app.example.com/dashboard');
    expect(reconcileUserInstallations).not.toHaveBeenCalled();
  });

  it('threads a safe same-site redirect param through to the final location', async () => {
    exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { provider_token: 'gho_x' } },
      error: null,
    });
    const res = await GET(req(`${CALLBACK}&redirect=%2Fdashboard%2F42%2Fapprovals`));
    expect(res.headers.get('location')).toBe('https://app.example.com/dashboard/42/approvals');
  });

  it('ignores an unsafe (off-site) redirect param, falling back to /dashboard', async () => {
    exchangeCodeForSession.mockResolvedValue({
      data: { user: { id: 'u1' }, session: { provider_token: 'gho_x' } },
      error: null,
    });
    const res = await GET(req(`${CALLBACK}&redirect=https%3A%2F%2Fevil.example.com`));
    expect(res.headers.get('location')).toBe('https://app.example.com/dashboard');
  });
});
