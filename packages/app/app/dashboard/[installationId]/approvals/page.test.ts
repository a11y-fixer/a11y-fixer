// Render tests for the approvals dashboard Server Component: the four branches an
// operator can land on — anonymous, not-viewable (404), free tier (upsell), and
// warranted (the queue + override-rate table) — plus the signing-key warning that
// guards against demoing an approval that mints no signed claim.
//
// protects=the page's auth/entitlement branching and the signing-config banner;
// fails_when=an anonymous user stops seeing the sign-in link, a not-yet-linked
// member stops getting the "refresh installations" recovery panel, the free tier
// stops showing the upsell, the warranted queue or override-rate table stops
// rendering, or the missing-signing-key warning is dropped; why_new=no page-level
// test existed; no_claim=does not exercise the decide route or ledger writes (see
// route.test.ts / approval-service.test.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ReactElement } from 'react';
import type { SemanticProposalRecord } from '../../../../src/db/store.js';

const {
  getSignedInUser,
  listInstallationsForUser,
  listSemanticProposalsByInstallation,
  listRepos,
  isWarranted,
  conformanceSigningConfigFromEnv,
  notFound,
} = vi.hoisted(() => ({
  getSignedInUser: vi.fn(),
  listInstallationsForUser: vi.fn(),
  listSemanticProposalsByInstallation: vi.fn(),
  listRepos: vi.fn(),
  isWarranted: vi.fn(),
  conformanceSigningConfigFromEnv: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('next/navigation', () => ({ notFound }));
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: unknown }) =>
    createElement('a', { href }, children as never),
}));
vi.mock('../../../lib/auth.js', () => ({ getSignedInUser }));
vi.mock('../../../lib/supabase.js', () => ({
  serviceRoleStore: () => ({ listInstallationsForUser, listSemanticProposalsByInstallation, listRepos }),
}));
vi.mock('../../../../src/entitlement/gate.js', () => ({ isWarranted }));
vi.mock('../../../../src/conformance/keyring.js', () => ({ conformanceSigningConfigFromEnv }));

import Page from './page.js';

function proposal(overrides: Partial<SemanticProposalRecord> = {}): SemanticProposalRecord {
  return {
    id: 'p1',
    repoId: 10,
    installationId: 42,
    claimId: 'c1',
    subjectKey: 's',
    criterion: '1.1.1',
    path: 'a.tsx',
    locator: 'line:1',
    altText: 'A cat',
    rationale: 'describes the image',
    confidence: 0.8,
    selfReportedConfidence: 0.8,
    diff: null,
    model: 'alt-text-agent/1',
    status: 'queued',
    decidedBy: null,
    editedValue: null,
    createdAt: 't',
    decidedAt: null,
    ...overrides,
  };
}

async function render(installationId = '42'): Promise<string> {
  const el = (await Page({ params: Promise.resolve({ installationId }) })) as ReactElement;
  return renderToStaticMarkup(el);
}

describe('ApprovalsPage', () => {
  beforeEach(() => {
    getSignedInUser.mockResolvedValue({ id: 'user-1' });
    listInstallationsForUser.mockResolvedValue([42]);
    listSemanticProposalsByInstallation.mockImplementation(async (_id: number, status?: string) =>
      status === 'queued' ? [proposal()] : [proposal()],
    );
    listRepos.mockResolvedValue([{ repoId: 10, fullName: 'acme/site' }]);
    isWarranted.mockResolvedValue(true);
    conformanceSigningConfigFromEnv.mockReturnValue({ signingKeyPem: 'pem', keyId: 'k' });
  });
  afterEach(() => vi.clearAllMocks());

  it('shows a sign-in link to anonymous visitors (not a 404)', async () => {
    getSignedInUser.mockResolvedValue(null);
    const html = await render();
    expect(html).toContain('href="/auth/login"');
    expect(html).toContain('Sign in with GitHub');
    expect(notFound).not.toHaveBeenCalled();
  });

  it('shows the "refresh installations" recovery panel for a not-yet-linked install (not a 404)', async () => {
    listInstallationsForUser.mockResolvedValue([99]);
    const html = await render();
    expect(notFound).not.toHaveBeenCalled();
    expect(html).toContain('isn’t linked to your account yet');
    // Re-auth link preserves the return path (open-redirect-safe, encoded).
    expect(html).toContain('href="/auth/login?redirect=%2Fdashboard%2F42%2Fapprovals"');
  });

  it('shows the warranted-tier upsell on the free tier', async () => {
    isWarranted.mockResolvedValue(false);
    const html = await render();
    expect(html).toContain('warranted SLA tier');
    expect(html).not.toContain('Override rate');
  });

  it('renders the queue and the override-rate table for a warranted install', async () => {
    const html = await render();
    expect(html).toContain('Alt-text approval queue');
    expect(html).toContain('Override rate');
    expect(html).toContain('acme/site');
    // signing configured → no warning banner
    expect(html).not.toContain('No conformance signing key is configured');
  });

  it('warns when no conformance signing key is configured', async () => {
    conformanceSigningConfigFromEnv.mockReturnValue(undefined);
    const html = await render();
    expect(html).toContain('No conformance signing key is configured');
  });
});
