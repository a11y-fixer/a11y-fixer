import { describe, it, expect, vi } from 'vitest';
import { BackendClient } from './backend-client.js';

function fakeFetch(status: number, body: unknown) {
  return vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  }));
}

describe('BackendClient', () => {
  it('sends a Bearer token and builds the approvals URL', async () => {
    const fetchImpl = fakeFetch(200, { proposals: [] });
    const client = new BackendClient('https://app.test', 'a11y_pat_x', fetchImpl as never);
    await client.listApprovals(42);
    expect(fetchImpl).toHaveBeenCalledWith('https://app.test/api/installations/42/approvals?status=queued', {
      headers: { authorization: 'Bearer a11y_pat_x', accept: 'application/json' },
    });
  });

  it('passes a non-default status through', async () => {
    const fetchImpl = fakeFetch(200, { proposals: [] });
    const client = new BackendClient('https://app.test', 't', fetchImpl as never);
    await client.listApprovals(1, 'approved');
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://app.test/api/installations/1/approvals?status=approved',
      expect.anything(),
    );
  });

  it('builds the conformance URL', async () => {
    const fetchImpl = fakeFetch(200, { ok: true, subjects: [] });
    const client = new BackendClient('https://app.test', 't', fetchImpl as never);
    const res = await client.conformanceStatus(7);
    expect(fetchImpl).toHaveBeenCalledWith('https://app.test/api/installations/7/conformance', expect.anything());
    expect(res.ok).toBe(true);
  });

  it('maps 401 to an actionable token error', async () => {
    const client = new BackendClient('https://app.test', 't', fakeFetch(401, {}) as never);
    await expect(client.conformanceStatus(1)).rejects.toThrow(/A11Y_API_TOKEN/);
  });

  it('maps 404 to an access/installation error', async () => {
    const client = new BackendClient('https://app.test', 't', fakeFetch(404, {}) as never);
    await expect(client.listApprovals(1)).rejects.toThrow(/no access|installation id is wrong/);
  });

  it('throws on other non-ok statuses', async () => {
    const client = new BackendClient('https://app.test', 't', fakeFetch(500, {}) as never);
    await expect(client.conformanceStatus(1)).rejects.toThrow(/status 500/);
  });

  it('exposes only read methods — no decide/approve/sign (the hard boundary)', () => {
    const surface = Object.getOwnPropertyNames(BackendClient.prototype);
    expect(surface).not.toContain('decide');
    expect(surface).not.toContain('approve');
    expect(surface).not.toContain('sign');
    expect(surface.filter((m) => m !== 'constructor' && !m.startsWith('_')).sort()).toEqual([
      'conformanceStatus',
      'get',
      'listApprovals',
    ]);
  });
});
