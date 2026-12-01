// End-to-end reachability of the approval surface for a FRESH/arbitrary install
// (issue #101). Unlike approval-service.test.ts (which tests decideProposal in
// isolation) and the decide route test (which mocks the store + service), this
// drives the whole chain the dashboard page and decide route depend on over the
// real MemoryStore: link the user → authorize the installation → resolve the
// warranted tier via the env override → list the queue → decide → read back the
// override-rate table data the page renders.
//
// protects=a fresh install being reachable and warranted-gated end-to-end, and
// the override-rate read-model the approvals page renders after decisions;
// fails_when=the env-override tier path, user↔installation linking, queue listing,
// or overrideRates aggregation regress; why_new=#101 wires these together for a
// brand-new install and nothing covered the whole path before;
// no_claim=does not exercise the HTTP route guards (decide/route.test.ts) or the
// Supabase store (MemoryStore stands in).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { MemoryStore } from '../db/memory-store.js';
import type { SemanticProposalRecord, SubscriptionRecord, InstallationRecord } from '../db/store.js';
import { authorizeInstallationView } from '../auth/installations.js';
import { isWarranted } from '../entitlement/gate.js';
import { decideProposal, overrideRates } from './approval-service.js';

const PEM = generateKeyPairSync('ed25519').privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const SIGNING = { signingKeyPem: PEM, keyId: 'conformance-2026' };
const AT = '2026-06-01T00:00:00Z';
const deps = { now: () => AT };

const DEMO_PLAN = 424242;
const INSTALL_ID = 98765432;
const ACCOUNT_ID = 1234;
const USER = 'user-fresh';

function installation(): InstallationRecord {
  return { installationId: INSTALL_ID, account: 'fresh-org', accountId: ACCOUNT_ID, suspendedAt: null };
}

function subscription(planId: number): SubscriptionRecord {
  return {
    accountId: ACCOUNT_ID,
    account: 'fresh-org',
    planId,
    planName: 'Warranted SLA (demo)',
    monthlyPriceInCents: 0,
    unitCount: 1,
    onFreeTrial: false,
    freeTrialEndsOn: null,
    nextBillingDate: null,
    cancelledAt: null,
  };
}

function proposal(n: number): SemanticProposalRecord {
  return {
    id: `prop-${n}`,
    repoId: 10,
    installationId: INSTALL_ID,
    claimId: `claim-${n}`,
    subjectKey: `component:${n}`,
    criterion: '1.1.1',
    path: `src/C${n}.tsx`,
    locator: 'line:1',
    altText: `alt ${n}`,
    rationale: '',
    confidence: 0.8,
    selfReportedConfidence: 0.8,
    diff: null,
    model: 'alt-text-agent/1',
    status: 'queued',
    decidedBy: null,
    editedValue: null,
    createdAt: AT,
    decidedAt: null,
  };
}

/** Everything the webhook + sign-in callback would set up for a reachable install. */
async function seedFreshInstall(store: MemoryStore, planId: number, queued: number): Promise<void> {
  await store.upsertInstallation(installation());
  await store.upsertSubscription(subscription(planId));
  await store.linkUserInstallation(USER, INSTALL_ID); // what the sign-in reconcile does
  for (let i = 0; i < queued; i++) await store.insertSemanticProposal(proposal(i));
}

describe('fresh-install approval reachability (#101)', () => {
  let store: MemoryStore;
  beforeEach(() => {
    store = new MemoryStore();
    process.env.WARRANTED_PLAN_IDS = String(DEMO_PLAN); // per-env go-live override
  });
  afterEach(() => {
    delete process.env.WARRANTED_PLAN_IDS;
  });

  it('a linked, env-warranted fresh install is viewable, warranted, and shows its queue', async () => {
    await seedFreshInstall(store, DEMO_PLAN, 3);

    const viewable = await store.listInstallationsForUser(USER);
    expect(authorizeInstallationView(viewable, INSTALL_ID)).toBe(true);
    expect(await isWarranted(store, INSTALL_ID)).toBe(true);

    const queue = await store.listSemanticProposalsByInstallation(INSTALL_ID, 'queued');
    expect(queue).toHaveLength(3);
  });

  it('without the env override the same install is NOT warranted (surface gated)', async () => {
    await seedFreshInstall(store, DEMO_PLAN, 1);
    delete process.env.WARRANTED_PLAN_IDS;
    expect(await isWarranted(store, INSTALL_ID)).toBe(false);
  });

  it('approve/edit/reject feed the override-rate table the page renders', async () => {
    await seedFreshInstall(store, DEMO_PLAN, 3);

    // Clean approve (not an override), edit-then-approve (override), reject (override).
    const clean = await decideProposal(store, { proposalId: 'prop-0', decision: 'approved', authorId: USER }, deps, SIGNING);
    expect(clean.humanClaimId).toBeTruthy(); // signing configured → human claim minted
    await decideProposal(store, { proposalId: 'prop-1', decision: 'approved', editedValue: 'a clearer alt', authorId: USER }, deps, SIGNING);
    await decideProposal(store, { proposalId: 'prop-2', decision: 'rejected', authorId: USER }, deps, SIGNING);

    const all = await store.listSemanticProposalsByInstallation(INSTALL_ID);
    const [row] = overrideRates(all);
    expect(row).toMatchObject({ criterion: '1.1.1', model: 'alt-text-agent/1', queued: 3, decided: 3, overrides: 2 });
    expect(row.rate).toBeCloseTo(2 / 3);
  });
});
