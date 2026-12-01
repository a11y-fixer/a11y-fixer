// OAuth return: exchange the code for a Supabase session, then reconcile the
// user's GitHub identity + visible installations into our tables. The pure
// GitHub calls live in src/auth/installations.ts (unit-tested); this shell wires
// them to the session and the service-role Store.
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../lib/auth.js';
import { serviceRoleStore } from '../../lib/supabase.js';
import { env } from '../../lib/env.js';
import { reconcileUserInstallations } from '../../../src/auth/installations.js';
import { safeRedirectPath } from '../../lib/safe-redirect.js';

export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  // Where to land after login — only ever a same-site path (see safeRedirectPath).
  const dest = safeRedirectPath(url.searchParams.get('redirect'), '/dashboard');
  if (!code) return NextResponse.redirect(`${env.appBaseUrl()}/dashboard?error=missing_code`);

  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return NextResponse.redirect(`${env.appBaseUrl()}/dashboard?error=auth_failed`);
  }

  // A fresh provider token lets us reconcile the user's identity + installations.
  // Cookie-restored sessions carry none, which is why a fresh install that landed
  // after the last interactive login needs this path re-run (the "refresh
  // installations" recovery link on the dashboard sends the operator back here).
  const token = data.session?.provider_token;
  if (token) {
    await reconcileUserInstallations(serviceRoleStore(), data.user.id, token, fetch);
  }

  return NextResponse.redirect(`${env.appBaseUrl()}${dest}`);
}
