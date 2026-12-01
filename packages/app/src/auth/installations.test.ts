import { describe, expect, it } from 'vitest';
import {
  authorizeInstallationView,
  fetchUserInstallations,
  fetchViewer,
  reconcileUserInstallations,
  type FetchLike,
  type InstallationLinkStore,
} from './installations.js';
import { MemoryStore } from '../db/memory-store.js';

function stubFetch(routes: Record<string, { ok?: boolean; status?: number; body: unknown }>): FetchLike {
  return async (url: string) => {
    const route = routes[url];
    if (!route) throw new Error(`unexpected fetch: ${url}`);
    return {
      ok: route.ok ?? true,
      status: route.status ?? 200,
      json: async () => route.body,
    };
  };
}

describe('fetchViewer', () => {
  it('returns the login and id', async () => {
    const fetchImpl = stubFetch({
      'https://api.github.com/user': { body: { login: 'octocat', id: 583231 } },
    });
    expect(await fetchViewer('tok', fetchImpl)).toEqual({ githubLogin: 'octocat', githubUserId: 583231 });
  });

  it('throws on a non-ok response', async () => {
    const fetchImpl = stubFetch({ 'https://api.github.com/user': { ok: false, status: 401, body: {} } });
    await expect(fetchViewer('tok', fetchImpl)).rejects.toThrow(/401/);
  });

  it('throws on an unexpected shape', async () => {
    const fetchImpl = stubFetch({ 'https://api.github.com/user': { body: { login: 1, id: 'x' } } });
    await expect(fetchViewer('tok', fetchImpl)).rejects.toThrow(/unexpected shape/);
  });
});

describe('fetchUserInstallations', () => {
  it('maps full installation records and skips malformed rows', async () => {
    const fetchImpl = stubFetch({
      'https://api.github.com/user/installations': {
        body: {
          installations: [
            { id: 1, account: { login: 'octo-org', id: 100 }, suspended_at: null },
            { id: 2, account: { login: 'acme', id: 200 }, suspended_at: '2026-01-01T00:00:00Z' },
            { id: 3 }, // no account — skipped
            { id: 'x', account: { login: 'bad', id: 300 } }, // non-numeric id — skipped
            { account: { login: 'noid', id: 400 } }, // no id — skipped
          ],
        },
      },
    });
    expect(await fetchUserInstallations('tok', fetchImpl)).toEqual([
      { installationId: 1, account: 'octo-org', accountId: 100, suspendedAt: null },
      { installationId: 2, account: 'acme', accountId: 200, suspendedAt: '2026-01-01T00:00:00Z' },
    ]);
  });

  it('returns [] when installations is absent', async () => {
    const fetchImpl = stubFetch({ 'https://api.github.com/user/installations': { body: {} } });
    expect(await fetchUserInstallations('tok', fetchImpl)).toEqual([]);
  });

  it('throws on a non-ok response', async () => {
    const fetchImpl = stubFetch({
      'https://api.github.com/user/installations': { ok: false, status: 403, body: {} },
    });
    await expect(fetchUserInstallations('tok', fetchImpl)).rejects.toThrow(/403/);
  });
});

describe('authorizeInstallationView', () => {
  it('allows a viewable id and denies others', () => {
    expect(authorizeInstallationView([1, 2, 3], 2)).toBe(true);
    expect(authorizeInstallationView([1, 2, 3], 9)).toBe(false);
    expect(authorizeInstallationView([], 1)).toBe(false);
  });
});

describe('reconcileUserInstallations', () => {
  function githubFor(installations: unknown[]): FetchLike {
    return stubFetch({
      'https://api.github.com/user': { body: { login: 'octocat', id: 583231 } },
      'https://api.github.com/user/installations': { body: { installations } },
    });
  }

  it('upserts the user and links every installation GitHub reports (fresh install reachable)', async () => {
    const store = new MemoryStore();
    const fetchImpl = githubFor([
      { id: 11, account: { login: 'octo-org', id: 100 }, suspended_at: null },
      { id: 22, account: { login: 'acme', id: 200 }, suspended_at: null },
    ]);

    await reconcileUserInstallations(store, 'user-1', 'tok', fetchImpl);

    // Both installations are now viewable by the user — no webhook needed.
    expect((await store.listInstallationsForUser('user-1')).sort((a, b) => a - b)).toEqual([11, 22]);
    expect(authorizeInstallationView(await store.listInstallationsForUser('user-1'), 22)).toBe(true);
    expect(await store.getInstallation(11)).toMatchObject({ installationId: 11, account: 'octo-org' });
  });

  it('is best-effort per installation: one failing link does not abort the rest', async () => {
    const base = new MemoryStore();
    const store: InstallationLinkStore = {
      upsertUser: (r) => base.upsertUser(r),
      upsertInstallation: (r) => base.upsertInstallation(r),
      linkUserInstallation: (userId, installationId) =>
        installationId === 11
          ? Promise.reject(new Error('boom'))
          : base.linkUserInstallation(userId, installationId),
    };
    const fetchImpl = githubFor([
      { id: 11, account: { login: 'octo-org', id: 100 }, suspended_at: null },
      { id: 22, account: { login: 'acme', id: 200 }, suspended_at: null },
    ]);

    await expect(reconcileUserInstallations(store, 'user-1', 'tok', fetchImpl)).resolves.toBeUndefined();
    expect(await base.listInstallationsForUser('user-1')).toEqual([22]);
  });
});
