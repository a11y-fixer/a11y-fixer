import { describe, it, expect } from 'vitest';
import { resolveBackendConfig, resolveInstallationId } from './config.js';

describe('resolveBackendConfig', () => {
  it('returns null when url or token is missing', () => {
    expect(resolveBackendConfig({})).toBeNull();
    expect(resolveBackendConfig({ A11Y_API_URL: 'https://x' })).toBeNull();
    expect(resolveBackendConfig({ A11Y_API_TOKEN: 't' })).toBeNull();
  });

  it('trims a trailing slash from the url', () => {
    const cfg = resolveBackendConfig({ A11Y_API_URL: 'https://x.test/', A11Y_API_TOKEN: 't' });
    expect(cfg).toEqual({ apiUrl: 'https://x.test', apiToken: 't' });
  });
});

describe('resolveInstallationId', () => {
  it('prefers an explicit integer arg', () => {
    expect(resolveInstallationId(5, { A11Y_INSTALLATION_ID: '9' })).toBe(5);
  });

  it('falls back to the env default', () => {
    expect(resolveInstallationId(undefined, { A11Y_INSTALLATION_ID: '9' })).toBe(9);
  });

  it('returns null when neither is a valid integer', () => {
    expect(resolveInstallationId(undefined, {})).toBeNull();
    expect(resolveInstallationId(undefined, { A11Y_INSTALLATION_ID: 'nope' })).toBeNull();
  });
});
