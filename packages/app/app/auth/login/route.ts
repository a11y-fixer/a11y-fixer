// Start GitHub OAuth via Supabase Auth. Redirects the browser to GitHub's
// consent screen; GitHub returns to /auth/callback.
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../lib/auth.js';
import { env } from '../../lib/env.js';
import { safeRedirectPath } from '../../lib/safe-redirect.js';

export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<Response> {
  // Preserve where the operator wanted to go, so re-authenticating to refresh a
  // freshly-installed-but-unlinked installation returns them to that page. Only a
  // same-site path survives safeRedirectPath (open-redirect guard).
  const dest = safeRedirectPath(new URL(req.url).searchParams.get('redirect'), '/dashboard');
  const callback = new URL(`${env.appBaseUrl()}/auth/callback`);
  if (dest !== '/dashboard') callback.searchParams.set('redirect', dest);

  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'github',
    options: {
      redirectTo: callback.toString(),
      // read:user to resolve identity; the App's installations are read with the
      // provider token against GET /user/installations.
      scopes: 'read:user',
    },
  });
  if (error || !data.url) {
    return NextResponse.json({ error: 'oauth_init_failed' }, { status: 500 });
  }
  return NextResponse.redirect(data.url);
}
