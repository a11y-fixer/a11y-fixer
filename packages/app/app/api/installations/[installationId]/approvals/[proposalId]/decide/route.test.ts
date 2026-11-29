// Tests for the proposal-decision route shell: the security-relevant wiring above
// the unit-tested core (CSRF same-origin guard, auth, 404-not-403 enumeration
// defense, cross-tenant proposal-ownership 404, decision allow-list 400, the
// 404/409 mapping of the service's typed errors, 303 redirect). The real error
// classes + isSameOrigin/authorizeInstallationView run; only env/auth/store/
// keyring/decideProposal are mocked.
//
// protects=the decide route's security wiring; fails_when=the same-origin guard,
// installation authz, proposal-ownership check or decision allow-list is removed
// or inverted, or the ProposalNotFound/AlreadyDecided → 404/409 mapping breaks;
// why_new=the route is new on this branch; no_claim=does not prove decideProposal's
// persistence/escalation (mocked) — that is covered by approval-service.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SemanticProposalRecord } from '../../../../../../../src/db/store.js';
import {
  ProposalNotFoundError,
  ProposalAlreadyDecidedError,
} from '../../../../../../../src/conformance/approval-service.js';

const { getSignedInUser, listInstallationsForUser, getSemanticProposal, decideProposal, isWarranted } = vi.hoisted(() => ({
  getSignedInUser: vi.fn(),
  listInstallationsForUser: vi.fn(),
  getSemanticProposal: vi.fn(),
  decideProposal: vi.fn(),
  isWarranted: vi.fn(),
}));

vi.mock('../../../../../../lib/env.js', () => ({ env: { appBaseUrl: () => 'https://app.example.com' } }));
vi.mock('../../../../../../lib/auth.js', () => ({ getSignedInUser }));
vi.mock('../../../../../../lib/supabase.js', () => ({
  serviceRoleStore: () => ({ listInstallationsForUser, getSemanticProposal }),
}));
vi.mock('../../../../../../../src/entitlement/gate.js', () => ({ isWarranted }));
vi.mock('../../../../../../../src/conformance/keyring.js', () => ({
  conformanceSigningConfigFromEnv: () => ({ signingKeyPem: 'pem', keyId: 'k' }),
}));
vi.mock('../../../../../../../src/conformance/approval-service.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../../../../src/conformance/approval-service.js')>();
  return { ...actual, decideProposal };
});

import { POST } from './route.js';

const params = (installationId: string, proposalId: string) => ({
  params: Promise.resolve({ installationId, proposalId }),
});

function proposal(installationId: number): SemanticProposalRecord {
  return {
    id: 'p1',
    repoId: 10,
    installationId,
    claimId: 'c1',
    subjectKey: 's',
    criterion: '1.1.1',
    path: 'a.tsx',
    locator: 'line:1',
    altText: 'alt',
    rationale: '',
    confidence: 0.8,
    selfReportedConfidence: 0.8,
    diff: null,
    model: 'alt-text-agent/1',
    status: 'queued',
    decidedBy: null,
    editedValue: null,
    createdAt: 't',
    decidedAt: null,
  };
}

function postRequest(opts: { origin?: string; fields?: Record<string, string> } = {}): Request {
  const form = new FormData();
  for (const [k, v] of Object.entries(opts.fields ?? {})) form.append(k, v);
  const headers: Record<string, string> = {};
  if (opts.origin !== undefined) headers['origin'] = opts.origin;
  return new Request('https://app.example.com/api/installations/42/approvals/p1/decide', {
    method: 'POST',
    headers,
    body: form,
  });
}

const ok = { origin: 'https://app.example.com' as const };

describe('POST /api/installations/[installationId]/approvals/[proposalId]/decide', () => {
  beforeEach(() => {
    getSignedInUser.mockResolvedValue({ id: 'user-1' });
    listInstallationsForUser.mockResolvedValue([42]);
    getSemanticProposal.mockResolvedValue(proposal(42));
    decideProposal.mockResolvedValue({ status: 'approved', humanClaimId: 'h1', edited: false });
    isWarranted.mockResolvedValue(true);
  });
  afterEach(() => vi.clearAllMocks());

  it('returns 403 cross-origin (CSRF guard) before any work', async () => {
    const res = await POST(postRequest({ origin: 'https://evil.example.com' }), params('42', 'p1'));
    expect(res.status).toBe(403);
    expect(getSignedInUser).not.toHaveBeenCalled();
  });

  it('returns 401 when signed out', async () => {
    getSignedInUser.mockResolvedValue(null);
    const res = await POST(postRequest({ ...ok, fields: { decision: 'approved' } }), params('42', 'p1'));
    expect(res.status).toBe(401);
  });

  it('returns 404 (not 403) when the user may not view the installation', async () => {
    listInstallationsForUser.mockResolvedValue([99]);
    const res = await POST(postRequest({ ...ok, fields: { decision: 'approved' } }), params('42', 'p1'));
    expect(res.status).toBe(404);
    expect(decideProposal).not.toHaveBeenCalled();
  });

  it('returns 403 when the installation is on the free tier (warranted-tier gate)', async () => {
    isWarranted.mockResolvedValue(false);
    const res = await POST(postRequest({ ...ok, fields: { decision: 'approved' } }), params('42', 'p1'));
    expect(res.status).toBe(403);
    expect(decideProposal).not.toHaveBeenCalled();
  });

  it('returns 404 when the proposal belongs to another installation (cross-tenant)', async () => {
    getSemanticProposal.mockResolvedValue(proposal(999));
    const res = await POST(postRequest({ ...ok, fields: { decision: 'approved' } }), params('42', 'p1'));
    expect(res.status).toBe(404);
    expect(decideProposal).not.toHaveBeenCalled();
  });

  it('returns 400 for a decision outside the allow-list', async () => {
    const res = await POST(postRequest({ ...ok, fields: { decision: 'maybe' } }), params('42', 'p1'));
    expect(res.status).toBe(400);
    expect(decideProposal).not.toHaveBeenCalled();
  });

  it('maps ProposalAlreadyDecidedError to 409', async () => {
    decideProposal.mockRejectedValue(new ProposalAlreadyDecidedError('p1'));
    const res = await POST(postRequest({ ...ok, fields: { decision: 'approved' } }), params('42', 'p1'));
    expect(res.status).toBe(409);
  });

  it('maps ProposalNotFoundError to 404', async () => {
    decideProposal.mockRejectedValue(new ProposalNotFoundError('p1'));
    const res = await POST(postRequest({ ...ok, fields: { decision: 'approved' } }), params('42', 'p1'));
    expect(res.status).toBe(404);
  });

  it('decides and 303-redirects to the approvals page on success', async () => {
    const res = await POST(
      postRequest({ ...ok, fields: { decision: 'approved', editedValue: 'A clearer alt' } }),
      params('42', 'p1'),
    );
    expect(decideProposal).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ proposalId: 'p1', decision: 'approved', editedValue: 'A clearer alt', authorId: 'user-1' }),
      expect.anything(),
      { signingKeyPem: 'pem', keyId: 'k' },
    );
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe('https://app.example.com/dashboard/42/approvals');
  });
});
