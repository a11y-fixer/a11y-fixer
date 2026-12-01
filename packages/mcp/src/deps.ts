// Dependency bundle injected into the tool handlers, so every tool is unit-
// testable with stubbed producers, a fake AI loader, and a fake backend client.
import { scanSource } from '@a11y-fixer/core';
import { BackendClient } from './backend-client.js';
import { resolveBackendConfig, resolveInstallationId, type BackendConfig } from './config.js';
import { defaultLoadProposer, type LoadProposer } from './ai.js';

export interface ServerDeps {
  /** The core scanner (JSX/HTML/URL dispatch). */
  scanSource: typeof scanSource;
  /** Lazily resolve the optional AI alt-text proposer. */
  loadProposer: LoadProposer;
  /** Read `A11Y_API_URL` / `A11Y_API_TOKEN`, or null when unset. */
  resolveBackend: () => BackendConfig | null;
  /** Resolve the installation id from a per-call arg or the env default. */
  resolveInstallationId: (arg?: number) => number | null;
  /** Build a read-only backend client from resolved config. */
  makeClient: (cfg: BackendConfig) => BackendClient;
}

export function defaultDeps(): ServerDeps {
  return {
    scanSource,
    loadProposer: defaultLoadProposer,
    resolveBackend: () => resolveBackendConfig(),
    resolveInstallationId: (arg) => resolveInstallationId(arg),
    makeClient: (cfg) => new BackendClient(cfg.apiUrl, cfg.apiToken),
  };
}
