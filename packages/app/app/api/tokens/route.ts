// #106: mint and revoke personal access tokens for machine clients (the MCP
// server). HUMAN-ONLY: POST, same-origin guarded, session-authenticated — a
// machine never mints. The plaintext is shown exactly ONCE in the response; only
// its hash is stored. A `intent` form field selects create vs revoke.
import { NextResponse } from 'next/server';
import { getSignedInUser } from '../../lib/auth.js';
import { serviceRoleStore } from '../../lib/supabase.js';
import { env } from '../../lib/env.js';
import { isSameOrigin } from '../../../src/http/same-origin.js';
import { mintToken } from '../../../src/auth/api-token.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] as string,
  );
}

/** The show-once page: the plaintext token, which is never recoverable later. */
function mintedPage(plaintext: string): Response {
  const base = env.appBaseUrl();
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>New API token</title></head>
<body>
<h1>Your new API token</h1>
<p>Copy it now — it is shown only once and cannot be retrieved later.</p>
<pre><code>${escapeHtml(plaintext)}</code></pre>
<p>Set it as <code>A11Y_API_TOKEN</code> in your MCP client configuration.</p>
<p><a href="${escapeHtml(base)}/dashboard/tokens">← Back to tokens</a></p>
</body></html>`;
  return new NextResponse(html, { status: 200, headers: { 'content-type': 'text/html; charset=utf-8' } });
}

export async function POST(req: Request): Promise<Response> {
  if (!isSameOrigin(req.headers.get('origin'), env.appBaseUrl())) {
    return new NextResponse('Forbidden', { status: 403 });
  }

  const user = await getSignedInUser();
  if (!user) return new NextResponse('Unauthorized', { status: 401 });

  const store = serviceRoleStore();
  const form = await req.formData();
  const intent = String(form.get('intent') ?? 'create');

  if (intent === 'revoke') {
    const id = String(form.get('tokenId') ?? '');
    if (!id) return new NextResponse('Bad request', { status: 400 });
    await store.revokeApiToken(id, user.id);
    return NextResponse.redirect(`${env.appBaseUrl()}/dashboard/tokens`, { status: 303 });
  }

  // create
  const name = String(form.get('name') ?? '').trim() || 'MCP token';
  const minted = mintToken();
  await store.insertApiToken({
    id: crypto.randomUUID(),
    userId: user.id,
    name,
    tokenPrefix: minted.prefix,
    tokenHash: minted.hash,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    expiresAt: null,
    revokedAt: null,
  });
  return mintedPage(minted.plaintext);
}
