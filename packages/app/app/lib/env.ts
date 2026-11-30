// Server-only environment access for the Next.js layer. Throws early (and
// loudly) if a required secret is missing, rather than failing deep in a request.
// Never log these values.
import 'server-only';

function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required env var: ${name}`);
  return value;
}

export const env = {
  supabaseUrl: () => required('SUPABASE_URL'),
  supabaseServiceRoleKey: () => required('SUPABASE_SERVICE_ROLE_KEY'),
  supabaseAnonKey: () => required('SUPABASE_ANON_KEY'),
  githubClientId: () => required('GITHUB_APP_CLIENT_ID'),
  githubClientSecret: () => required('GITHUB_APP_CLIENT_SECRET'),
  appBaseUrl: () => required('APP_BASE_URL'),
  // App-level credentials (M4 scan orchestration): used to mint installation
  // tokens for dispatching workflows. Already in the Vercel secret list.
  githubAppId: () => required('GITHUB_APP_ID'),
  githubAppPrivateKey: () => required('GITHUB_APP_PRIVATE_KEY'),
  // Ed25519 PKCS#8 PEM used to mint free-tier license keys (M5). MUST be the key
  // pair of the public key embedded in the Action's license.ts, or issued keys
  // won't verify. Verify once with scripts/check-signing-key.mjs.
  licenseSigningKey: () => required('LICENSE_SIGNING_KEY'),
  // Optional, comma/space-separated GitHub logins allowed to view the internal
  // telemetry analytics page. Not required(): when unset, no one qualifies and
  // the page 404s for everyone (see src/admin/access.ts).
  adminGithubLogins: () => process.env['ADMIN_GITHUB_LOGINS'] ?? '',
  // Phase 1 conformance ledger. DEDICATED Ed25519 key, separate from the license
  // key (decision D1). OPTIONAL: when unset, the webhook sink ingests scans but
  // appends no signed claims. See src/conformance/keyring.ts for the full set.
  conformanceSigningKey: (): string | undefined => process.env.CONFORMANCE_SIGNING_KEY,
  conformanceKeyId: (): string | undefined => process.env.CONFORMANCE_KEY_ID,
  // Shared secret gating the internal PDF-rendering function (app/api/internal/pdf),
  // which is the ONLY function that carries the headless browser. Callers send it
  // in the `x-internal-pdf-secret` header (see app/lib/pdf-client.ts). OPTIONAL:
  // when unset, the PDF endpoint returns 501 and callers surface the same
  // "PDF unavailable" path as a missing browser, so HTML/DOCX keep working.
  internalPdfSecret: (): string | undefined => process.env.INTERNAL_PDF_SECRET,
};
