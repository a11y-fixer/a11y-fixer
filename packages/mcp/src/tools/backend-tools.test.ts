import { describe, it, expect, vi } from 'vitest';
import { registerCheckConformance } from './check-conformance.js';
import { registerListApprovals } from './list-approvals.js';
import { CapturingServer } from '../test-harness.js';
import type { ServerDeps } from '../deps.js';
import { BackendClient } from '../backend-client.js';

function depsWith(over: Partial<ServerDeps>): ServerDeps {
  return {
    scanSource: vi.fn() as never,
    loadProposer: async () => ({ available: false, reason: 'x' }),
    resolveBackend: () => null,
    resolveInstallationId: () => null,
    makeClient: () => {
      throw new Error('unused');
    },
    ...over,
  };
}

describe('check_conformance_status', () => {
  it('errors when the backend is not configured', async () => {
    const cap = new CapturingServer();
    registerCheckConformance(cap.asMcpServer(), depsWith({}));
    const res = await cap.call('check_conformance_status', {});
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/A11Y_API_URL and A11Y_API_TOKEN/);
  });

  it('errors when no installation id resolves', async () => {
    const cap = new CapturingServer();
    registerCheckConformance(
      cap.asMcpServer(),
      depsWith({ resolveBackend: () => ({ apiUrl: 'https://x', apiToken: 't' }) }),
    );
    const res = await cap.call('check_conformance_status', {});
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/installation id/);
  });

  it('returns the conformance status JSON on success', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ ok: true, subjects: [] }) }));
    const cap = new CapturingServer();
    registerCheckConformance(
      cap.asMcpServer(),
      depsWith({
        resolveBackend: () => ({ apiUrl: 'https://x', apiToken: 't' }),
        resolveInstallationId: () => 12,
        makeClient: (cfg) => new BackendClient(cfg.apiUrl, cfg.apiToken, fetchImpl as never),
      }),
    );
    const res = await cap.call('check_conformance_status', {});
    expect(res.isError).toBe(false);
    expect(res.text).toMatch(/"ok": true/);
  });

  it('surfaces a backend error', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: false, status: 401, json: async () => ({}) }));
    const cap = new CapturingServer();
    registerCheckConformance(
      cap.asMcpServer(),
      depsWith({
        resolveBackend: () => ({ apiUrl: 'https://x', apiToken: 't' }),
        resolveInstallationId: () => 12,
        makeClient: (cfg) => new BackendClient(cfg.apiUrl, cfg.apiToken, fetchImpl as never),
      }),
    );
    const res = await cap.call('check_conformance_status', {});
    expect(res.isError).toBe(true);
    expect(res.text).toMatch(/A11Y_API_TOKEN/);
  });
});

describe('list_approval_queue', () => {
  it('passes the status filter and returns JSON', async () => {
    const fetchImpl = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ proposals: [{ id: '1' }] }) }));
    const cap = new CapturingServer();
    registerListApprovals(
      cap.asMcpServer(),
      depsWith({
        resolveBackend: () => ({ apiUrl: 'https://x', apiToken: 't' }),
        resolveInstallationId: () => 3,
        makeClient: (cfg) => new BackendClient(cfg.apiUrl, cfg.apiToken, fetchImpl as never),
      }),
    );
    const res = await cap.call('list_approval_queue', { status: 'approved' });
    expect(res.isError).toBe(false);
    expect(res.text).toMatch(/"proposals"/);
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://x/api/installations/3/approvals?status=approved',
      expect.anything(),
    );
  });

  it('errors without config', async () => {
    const cap = new CapturingServer();
    registerListApprovals(cap.asMcpServer(), depsWith({}));
    const res = await cap.call('list_approval_queue', {});
    expect(res.isError).toBe(true);
  });
});
