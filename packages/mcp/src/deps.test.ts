import { describe, it, expect } from 'vitest';
import { defaultDeps } from './deps.js';
import { BackendClient } from './backend-client.js';

describe('defaultDeps', () => {
  it('wires the real scanner, proposer loader, and backend resolvers', () => {
    const deps = defaultDeps();
    expect(typeof deps.scanSource).toBe('function');
    expect(typeof deps.loadProposer).toBe('function');
    expect(typeof deps.resolveBackend).toBe('function');
    expect(typeof deps.resolveInstallationId).toBe('function');
    expect(deps.makeClient({ apiUrl: 'https://x', apiToken: 't' })).toBeInstanceOf(BackendClient);
  });
});
