// #106: manage personal access tokens for machine clients (the MCP server).
// A token is minted here (shown once by the POST route), inherits the user's
// installation visibility, and is read-only on the API. Thin Server Component
// over the Store; mint/revoke go through the same-origin, session-guarded
// /api/tokens route.
import Link from 'next/link';
import { getSignedInUser } from '../../lib/auth.js';
import { serviceRoleStore } from '../../lib/supabase.js';

export const dynamic = 'force-dynamic';

export default async function TokensPage() {
  const user = await getSignedInUser();
  if (!user) {
    return (
      <main className="container">
        <p className="panel">
          <a href="/auth/login">Sign in with GitHub</a> to manage API tokens.
        </p>
      </main>
    );
  }

  const store = serviceRoleStore();
  const tokens = await store.listApiTokensForUser(user.id);

  return (
    <main className="container">
      <p className="muted">
        <Link href="/dashboard">← Dashboard</Link>
      </p>
      <h1>API tokens</h1>
      <p className="muted">
        Personal access tokens let the a11y-fixer MCP server read your conformance ledger and
        approval queue. A token inherits your installation visibility and is read-only — it can
        never approve, decide, or sign. The token is shown once, at creation.
      </p>

      <form className="panel" method="post" action="/api/tokens">
        <input type="hidden" name="intent" value="create" />
        <label htmlFor="token-name">Name</label>{' '}
        <input id="token-name" name="name" type="text" placeholder="MCP token" />{' '}
        <button type="submit">Create token</button>
      </form>

      {tokens.length === 0 ? (
        <p className="panel muted">No tokens yet.</p>
      ) : (
        <div className="panel" style={{ padding: 0 }}>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Prefix</th>
                <th>Created</th>
                <th>Last used</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {tokens.map(t => (
                <tr key={t.id}>
                  <td>{t.name}</td>
                  <td className="muted">
                    <code>{t.tokenPrefix}…</code>
                  </td>
                  <td className="muted">{t.createdAt.slice(0, 10)}</td>
                  <td className="muted">{t.lastUsedAt ? t.lastUsedAt.slice(0, 10) : 'never'}</td>
                  <td className={t.revokedAt ? 'tone-warn' : 'tone-good'}>
                    {t.revokedAt ? 'revoked' : 'active'}
                  </td>
                  <td>
                    {!t.revokedAt && (
                      <form method="post" action="/api/tokens">
                        <input type="hidden" name="intent" value="revoke" />
                        <input type="hidden" name="tokenId" value={t.id} />
                        <button type="submit">Revoke</button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
