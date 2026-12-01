// protects=the conformance read route's security wiring (#106): token auth,
// 404-not-403 installation enumeration defense, warranted-tier gate, keyring-not-
// configured 503, and installation-scoped ledger read; fails_when=the token auth,
// install authz, warranted gate, or subject-key scoping is removed/inverted;
// no_claim=does not prove buildLedgerReadModel's verification (mocked) — that is
// covered by ledger-verify.test.ts.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hashToken } from '../../../../../src/auth/api-token.js';
import type { ApiTokenRecord } from '../../../../../src/db/store.js';

const h = vi.hoisted(() => ({
  findApiTokenByHash: vi.fn(),
  touchApiTokenLastUsed: vi.fn(),
  listInstallationsForUser: vi.fn(),
  isWarranted: vi.fn(),
  keyring: vi.fn(),
  buildLedgerReadModel: vi.fn(),
  installationSubjectKeys: vi.fn(),
}));

vi.mock('../../../../lib/supabase.js', () => ({
  serviceRoleStore: () => ({
    findApiTokenByHash: h.findApiTokenByHash,
    touchApiTokenLastUsed: h.touchApiTokenLastUsed,
    listInstallationsForUser: h.listInstallationsForUser,
  }),
}));
vi.mock('../../../../../src/entitlement/gate.js', () => ({ isWarranted: h.isWarranted }));
vi.mock('../../../../../src/conformance/keyring.js', () => ({ conformanceKeyringFromEnv: h.keyring }));
vi.mock('../../../../../src/conformance/ledger-verify.js', () => ({ buildLedgerReadModel: h.buildLedgerReadModel }));
vi.mock('../../../../../src/conformance/installation-ledger.js', () => ({ installationSubjectKeys: h.installationSubjectKeys }));

import { GET } from './route.js';

const params = (installationId: string) => ({ params: Promise.resolve({ installationId }) });

function activeToken(plaintext: string): ApiTokenRecord {
  return {
    id: 'tok', userId: 'u1', name: 't', tokenPrefix: 'a11y_pat_xxxx',
    tokenHash: hashToken(plaintext), createdAt: 't', lastUsedAt: null, expiresAt: null, revokedAt: null,
  };
}

function req(token?: string) {
  const headers = new Headers();
  if (token) headers.set('authorization', `Bearer ${token}`);
  return new Request('https://app.test/api/installations/5/conformance', { headers });
}

afterEach(() => vi.clearAllMocks());

describe('GET conformance', () => {
  it('401 without a token', async () => {
    h.findApiTokenByHash.mockResolvedValue(null);
    expect((await GET(req(), params('5'))).status).toBe(401);
  });

  it('401 with an unknown token', async () => {
    h.findApiTokenByHash.mockResolvedValue(null);
    expect((await GET(req('a11y_pat_nope'), params('5'))).status).toBe(401);
  });

  it('404 for a non-integer id', async () => {
    expect((await GET(req('a11y_pat_x'), params('abc'))).status).toBe(404);
  });

  it('404 when the token’s user cannot view the installation', async () => {
    h.findApiTokenByHash.mockResolvedValue(activeToken('a11y_pat_valid'));
    h.listInstallationsForUser.mockResolvedValue([999]);
    expect((await GET(req('a11y_pat_valid'), params('5'))).status).toBe(404);
  });

  it('403 when the installation is not warranted', async () => {
    h.findApiTokenByHash.mockResolvedValue(activeToken('a11y_pat_valid'));
    h.listInstallationsForUser.mockResolvedValue([5]);
    h.isWarranted.mockResolvedValue(false);
    expect((await GET(req('a11y_pat_valid'), params('5'))).status).toBe(403);
  });

  it('503 when the keyring is not configured', async () => {
    h.findApiTokenByHash.mockResolvedValue(activeToken('a11y_pat_valid'));
    h.listInstallationsForUser.mockResolvedValue([5]);
    h.isWarranted.mockResolvedValue(true);
    h.keyring.mockReturnValue({});
    expect((await GET(req('a11y_pat_valid'), params('5'))).status).toBe(503);
  });

  it('200 with the installation-scoped ledger model', async () => {
    h.findApiTokenByHash.mockResolvedValue(activeToken('a11y_pat_valid'));
    h.listInstallationsForUser.mockResolvedValue([5]);
    h.isWarranted.mockResolvedValue(true);
    h.keyring.mockReturnValue({ 'k-2026': 'pub' });
    h.installationSubjectKeys.mockResolvedValue(['repo:10|path:a']);
    h.buildLedgerReadModel.mockResolvedValue({ ok: true, subjects: [{ subjectKey: 'repo:10|path:a' }] });

    const res = await GET(req('a11y_pat_valid'), params('5'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, subjects: [{ subjectKey: 'repo:10|path:a' }] });
    expect(h.installationSubjectKeys).toHaveBeenCalledWith(expect.anything(), 5);
    expect(h.buildLedgerReadModel).toHaveBeenCalledWith(expect.anything(), { 'k-2026': 'pub' }, ['repo:10|path:a']);
    // the token's last-used timestamp was recorded
    expect(h.touchApiTokenLastUsed).toHaveBeenCalled();
  });
});
