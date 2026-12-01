// protects=the approval-queue read route's security wiring (#106): token auth,
// 404-not-403 enumeration defense, warranted-tier gate, status allow-list, and
// that it is READ-ONLY (no decide/sign here); fails_when=the token auth, install
// authz, warranted gate, or status validation is removed/inverted, or a write
// verb is added; no_claim=does not prove the store query itself (mocked).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hashToken } from '../../../../../src/auth/api-token.js';
import type { ApiTokenRecord } from '../../../../../src/db/store.js';
import * as routeModule from './route.js';

const h = vi.hoisted(() => ({
  findApiTokenByHash: vi.fn(),
  touchApiTokenLastUsed: vi.fn(),
  listInstallationsForUser: vi.fn(),
  listSemanticProposalsByInstallation: vi.fn(),
  isWarranted: vi.fn(),
}));

vi.mock('../../../../lib/supabase.js', () => ({
  serviceRoleStore: () => ({
    findApiTokenByHash: h.findApiTokenByHash,
    touchApiTokenLastUsed: h.touchApiTokenLastUsed,
    listInstallationsForUser: h.listInstallationsForUser,
    listSemanticProposalsByInstallation: h.listSemanticProposalsByInstallation,
  }),
}));
vi.mock('../../../../../src/entitlement/gate.js', () => ({ isWarranted: h.isWarranted }));

const { GET } = routeModule;

const params = (installationId: string) => ({ params: Promise.resolve({ installationId }) });

function activeToken(plaintext: string): ApiTokenRecord {
  return {
    id: 'tok', userId: 'u1', name: 't', tokenPrefix: 'a11y_pat_xxxx',
    tokenHash: hashToken(plaintext), createdAt: 't', lastUsedAt: null, expiresAt: null, revokedAt: null,
  };
}

function req(token: string | undefined, status?: string) {
  const headers = new Headers();
  if (token) headers.set('authorization', `Bearer ${token}`);
  const q = status ? `?status=${status}` : '';
  return new Request(`https://app.test/api/installations/5/approvals${q}`, { headers });
}

afterEach(() => vi.clearAllMocks());

describe('GET approvals', () => {
  it('401 without a token', async () => {
    h.findApiTokenByHash.mockResolvedValue(null);
    expect((await GET(req(undefined), params('5'))).status).toBe(401);
  });

  it('404 when the token’s user cannot view the installation', async () => {
    h.findApiTokenByHash.mockResolvedValue(activeToken('a11y_pat_v'));
    h.listInstallationsForUser.mockResolvedValue([42]);
    expect((await GET(req('a11y_pat_v'), params('5'))).status).toBe(404);
  });

  it('403 when not warranted', async () => {
    h.findApiTokenByHash.mockResolvedValue(activeToken('a11y_pat_v'));
    h.listInstallationsForUser.mockResolvedValue([5]);
    h.isWarranted.mockResolvedValue(false);
    expect((await GET(req('a11y_pat_v'), params('5'))).status).toBe(403);
  });

  it('400 for an invalid status', async () => {
    h.findApiTokenByHash.mockResolvedValue(activeToken('a11y_pat_v'));
    h.listInstallationsForUser.mockResolvedValue([5]);
    h.isWarranted.mockResolvedValue(true);
    expect((await GET(req('a11y_pat_v', 'bogus'), params('5'))).status).toBe(400);
  });

  it('defaults to queued and returns the proposals', async () => {
    h.findApiTokenByHash.mockResolvedValue(activeToken('a11y_pat_v'));
    h.listInstallationsForUser.mockResolvedValue([5]);
    h.isWarranted.mockResolvedValue(true);
    h.listSemanticProposalsByInstallation.mockResolvedValue([{ id: 'p1' }]);
    const res = await GET(req('a11y_pat_v'), params('5'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ proposals: [{ id: 'p1' }] });
    expect(h.listSemanticProposalsByInstallation).toHaveBeenCalledWith(5, 'queued');
  });

  it('passes an explicit valid status through', async () => {
    h.findApiTokenByHash.mockResolvedValue(activeToken('a11y_pat_v'));
    h.listInstallationsForUser.mockResolvedValue([5]);
    h.isWarranted.mockResolvedValue(true);
    h.listSemanticProposalsByInstallation.mockResolvedValue([]);
    await GET(req('a11y_pat_v', 'approved'), params('5'));
    expect(h.listSemanticProposalsByInstallation).toHaveBeenCalledWith(5, 'approved');
  });

  it('exposes only GET — no write/sign verb on the module (the hard boundary)', () => {
    expect(typeof routeModule.GET).toBe('function');
    for (const verb of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      expect((routeModule as Record<string, unknown>)[verb]).toBeUndefined();
    }
  });
});
