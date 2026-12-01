// Environment configuration for the MCP server's backend-read tools
// (`check_conformance_status`, `list_approval_queue`). The local scan/propose
// tools need none of this — they run fully in-process.

export interface BackendConfig {
  /** Base URL of the deployed a11y-fixer app, e.g. https://app.a11y-fixer.com. */
  apiUrl: string;
  /** A user-scoped personal access token (`a11y_pat_…`) minted in the dashboard. */
  apiToken: string;
}

type Env = Record<string, string | undefined>;

/**
 * Resolve the backend config from the environment, or `null` when either the
 * URL or the token is missing. The read tools surface a clear, actionable error
 * when this is null rather than failing deep in an HTTP call.
 */
export function resolveBackendConfig(env: Env = process.env): BackendConfig | null {
  const apiUrl = env['A11Y_API_URL']?.trim();
  const apiToken = env['A11Y_API_TOKEN']?.trim();
  if (!apiUrl || !apiToken) return null;
  // Normalize away a trailing slash so path concatenation stays clean.
  return { apiUrl: apiUrl.replace(/\/+$/, ''), apiToken };
}

/**
 * The installation id a read tool should target: an explicit per-call argument
 * wins, else the `A11Y_INSTALLATION_ID` default. Returns `null` when neither is
 * a valid integer so the caller can explain how to supply it.
 */
export function resolveInstallationId(
  arg: number | undefined,
  env: Env = process.env,
): number | null {
  if (Number.isInteger(arg)) return arg as number;
  const fromEnv = Number(env['A11Y_INSTALLATION_ID']);
  return Number.isInteger(fromEnv) ? fromEnv : null;
}
