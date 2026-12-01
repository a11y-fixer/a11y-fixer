// Validate a post-login `redirect` target. We only ever send the browser back to
// a same-site path, never to an attacker-supplied absolute URL — an open redirect
// off the back of our OAuth callback would be a phishing primitive. A valid target
// is a single-slash-rooted path ("/dashboard/7/approvals"); anything else
// (absolute URL, protocol-relative "//host", or a non-path) falls back to `fallback`.
export function safeRedirectPath(raw: string | null | undefined, fallback = '/dashboard'): string {
  if (!raw) return fallback;
  // Must be rooted, and must not be protocol-relative ("//evil.example.com") or a
  // backslash variant that some parsers treat as a scheme/host separator.
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return fallback;
  // No control chars, and it must parse as a path under our own origin.
  if (/[\u0000-\u001f]/.test(raw)) return fallback;
  try {
    const u = new URL(raw, 'https://app.invalid');
    if (u.origin !== 'https://app.invalid') return fallback;
    return `${u.pathname}${u.search}`;
  } catch {
    return fallback;
  }
}
