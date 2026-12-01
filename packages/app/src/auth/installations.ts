// Resolve a signed-in user's identity and which installations they may view.
//
// Pure except for an injected `fetch`, so the whole "who can see what" core is
// unit-testable with no network. The thin `app/auth/callback` shell passes the
// real global `fetch` and the OAuth access token; the result is persisted via
// the Store (`upsertUser` + `linkUserInstallation`) and enforced again at the
// database by RLS keyed on `auth.uid()`.
import type { InstallationRecord, UserRecord } from '../db/store.js';

/** A fetch with just the surface we use, so tests can inject a stub. */
export type FetchLike = (url: string, init?: { headers?: Record<string, string> }) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

const GITHUB_API = 'https://api.github.com';

function authHeaders(token: string): Record<string, string> {
  return {
    authorization: `Bearer ${token}`,
    accept: 'application/vnd.github+json',
    'x-github-api-version': '2022-11-28',
  };
}

/** The signed-in GitHub user, from `GET /user`. */
export async function fetchViewer(token: string, fetchImpl: FetchLike): Promise<Omit<UserRecord, 'userId'>> {
  const res = await fetchImpl(`${GITHUB_API}/user`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(`GitHub GET /user failed: ${res.status}`);
  const body = (await res.json()) as { login?: unknown; id?: unknown };
  if (typeof body.login !== 'string' || typeof body.id !== 'number') {
    throw new Error('GitHub GET /user returned an unexpected shape');
  }
  return { githubLogin: body.login, githubUserId: body.id };
}

/**
 * The installations the user can access, from `GET /user/installations`. Only
 * installations of THIS App are returned by that endpoint (user-to-server token),
 * so the result is already scoped. Each row carries enough of the account to
 * upsert an `installations` record directly, so sign-in can link the user
 * without waiting for the `installation` webhook to land (which otherwise races
 * the OAuth callback and leaves a fresh install unlinked). Rows missing a numeric
 * id or a well-formed account are skipped rather than failing the whole login.
 */
export async function fetchUserInstallations(token: string, fetchImpl: FetchLike): Promise<InstallationRecord[]> {
  const res = await fetchImpl(`${GITHUB_API}/user/installations`, { headers: authHeaders(token) });
  if (!res.ok) throw new Error(`GitHub GET /user/installations failed: ${res.status}`);
  const body = (await res.json()) as { installations?: unknown };
  if (!Array.isArray(body.installations)) return [];
  const records: InstallationRecord[] = [];
  for (const row of body.installations) {
    const r = row as { id?: unknown; account?: { login?: unknown; id?: unknown }; suspended_at?: unknown };
    if (typeof r.id !== 'number') continue;
    if (typeof r.account?.login !== 'string' || typeof r.account?.id !== 'number') continue;
    records.push({
      installationId: r.id,
      account: r.account.login,
      accountId: r.account.id,
      suspendedAt: typeof r.suspended_at === 'string' ? r.suspended_at : null,
    });
  }
  return records;
}

/**
 * Whether a user may view a requested installation, given the ids they can see.
 * The dashboard calls this before reading an installation's scans so a crafted
 * URL cannot reveal another org's data even before RLS.
 */
export function authorizeInstallationView(viewableIds: number[], requestedId: number): boolean {
  return viewableIds.includes(requestedId);
}
