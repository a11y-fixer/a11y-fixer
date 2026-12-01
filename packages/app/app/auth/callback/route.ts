// OAuth return: exchange the code for a Supabase session, then reconcile the
// user's GitHub identity + visible installations into our tables. The pure
// GitHub calls live in src/auth/installations.ts (unit-tested); this shell wires
// them to the session and the service-role Store.
import { NextResponse } from 'next/server';
import { supabaseServer } from '../../lib/auth.js';
import { serviceRoleStore } from '../../lib/supabase.js';
import { env } from '../../lib/env.js';
import { fetchUserInstallations, fetchViewer } from '../../../src/auth/installations.js';

export const dynamic = 'force-dynamic';

export async function GET(req: Request): Promise<Response> {
  const url = new URL(req.url);
  const code = url.searchParams.get('code');
  if (!code) return NextResponse.redirect(`${env.appBaseUrl()}/dashboard?error=missing_code`);

  const supabase = await supabaseServer();
  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    return NextResponse.redirect(`${env.appBaseUrl()}/dashboard?error=auth_failed`);
  }

  const token = data.session?.provider_token;
  if (token) {
    const store = serviceRoleStore();
    const viewer = await fetchViewer(token, fetch);
    await store.upsertUser({ userId: data.user.id, ...viewer });
    const installations = await fetchUserInstallations(token, fetch);
    for (const installation of installations) {
      // Upsert the installation from GitHub's own view before linking, so a
      // fresh install is reachable immediately — without this, a sign-in that
      // races ahead of the `installation` webhook would hit a FK violation and
      // leave the user unlinked until some later login that happens to carry a
      // provider token (cookie-restored sessions carry none). The webhook
      // remains the authority for repo scope and suspend state.
      try {
        await store.upsertInstallation(installation);
        await store.linkUserInstallation(data.user.id, installation.installationId);
      } catch {
        // Best-effort per installation; never fail the whole login.
      }
    }
  }

  return NextResponse.redirect(`${env.appBaseUrl()}/dashboard`);
}
