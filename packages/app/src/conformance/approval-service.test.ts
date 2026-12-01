import { describe, it, expect, beforeEach } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { MemoryStore } from '../db/memory-store.js';
import { writeClaims } from './ledger.js';
import { componentSubjectKey } from './claim.js';
import type { SemanticProposalRecord } from '../db/store.js';
import {
  decideProposal,
  overrideRates,
  calibrationReadiness,
  T_CALIBRATION_BAR,
  ProposalNotFoundError,
  ProposalAlreadyDecidedError,
} from './approval-service.js';

const kp = generateKeyPairSync('ed25519');
const PEM = kp.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const KEY_ID = 'conformance-2026';
const SIGNING = { signingKeyPem: PEM, keyId: KEY_ID };
const REPO = 42;
const AT = '2026-03-10T00:00:00Z';
const deps = { now: () => AT };

const SUBJECT = componentSubjectKey(REPO, 'src/P.tsx', 'line:12');

/** Write the semantic claim onto the chain and queue a proposal viewing it. */
async function seed(
  store: MemoryStore,
  over: Partial<SemanticProposalRecord> = {},
): Promise<SemanticProposalRecord> {
  const [claim] = await writeClaims({
    store,
    drafts: [
      {
        body: {
          subjectKind: 'component',
          subjectKey: SUBJECT,
          criterion: '1.1.1',
          wcagVersion: '2.2',
          level: 'A',
          state: 'pass',
          method: 'semantic',
          confidence: 0.8,
          assertedBy: 'alt-text-agent/1',
          assertedAt: AT,
        },
        evidence: { type: 'agent-rationale', producerVersion: 'alt-text-agent/1', blob: { altText: 'a model' } },
      },
    ],
    signingKeyPem: PEM,
    keyId: KEY_ID,
  });
  const record: SemanticProposalRecord = {
    id: 'prop-1',
    repoId: REPO,
    installationId: 7,
    claimId: claim.id,
    subjectKey: SUBJECT,
    criterion: '1.1.1',
    path: 'src/P.tsx',
    locator: 'line:12',
    altText: 'A model wearing a jacket',
    rationale: 'product section',
    confidence: 0.8,
    selfReportedConfidence: 0.8,
    diff: '- x\n+ y',
    model: 'alt-text-agent/1',
    status: 'queued',
    decidedBy: null,
    editedValue: null,
    createdAt: AT,
    decidedAt: null,
    ...over,
  };
  await store.insertSemanticProposal(record);
  return record;
}

describe('decideProposal', () => {
  let store: MemoryStore;
  beforeEach(() => {
    store = new MemoryStore();
  });

  it('approve mints a human claim that supersedes the semantic one', async () => {
    const p = await seed(store);
    const result = await decideProposal(
      store,
      { proposalId: p.id, decision: 'approved', authorId: 'user-1' },
      deps,
      SIGNING,
    );
    expect(result.status).toBe('approved');
    expect(result.humanClaimId).toBeTruthy();

    const chain = await store.listClaims(SUBJECT);
    const human = chain.find(c => c.method === 'human')!;
    const semantic = chain.find(c => c.method === 'semantic')!;
    expect(human.state).toBe('pass');
    expect(human.confidence).toBe(1);
    expect(human.supersedes).toBe(semantic.id); // the escalation
    expect((await store.getSemanticProposal(p.id))!.status).toBe('approved');
  });

  it('edit-then-approve carries the edited value and counts as an override', async () => {
    const p = await seed(store);
    const result = await decideProposal(
      store,
      { proposalId: p.id, decision: 'approved', editedValue: 'A model in a wool coat', authorId: 'user-1' },
      deps,
      SIGNING,
    );
    expect(result.edited).toBe(true);
    const stored = (await store.getSemanticProposal(p.id))!;
    expect(stored.editedValue).toBe('A model in a wool coat');
  });

  it('an edit equal to the proposal is NOT an override', async () => {
    const p = await seed(store);
    const result = await decideProposal(
      store,
      { proposalId: p.id, decision: 'approved', editedValue: p.altText, authorId: 'user-1' },
      deps,
      SIGNING,
    );
    expect(result.edited).toBe(false);
    expect((await store.getSemanticProposal(p.id))!.editedValue).toBeNull();
  });

  it('reject records the decision and writes NO human claim (stays un-warranted)', async () => {
    const p = await seed(store);
    const result = await decideProposal(
      store,
      { proposalId: p.id, decision: 'rejected', authorId: 'user-1' },
      deps,
      SIGNING,
    );
    expect(result.humanClaimId).toBeNull();
    const chain = await store.listClaims(SUBJECT);
    expect(chain.some(c => c.method === 'human')).toBe(false);
    expect((await store.getSemanticProposal(p.id))!.status).toBe('rejected');
  });

  it('throws on an unknown or already-decided proposal', async () => {
    await expect(
      decideProposal(store, { proposalId: 'nope', decision: 'approved', authorId: 'u' }, deps, SIGNING),
    ).rejects.toBeInstanceOf(ProposalNotFoundError);

    const p = await seed(store);
    await decideProposal(store, { proposalId: p.id, decision: 'rejected', authorId: 'u' }, deps, SIGNING);
    await expect(
      decideProposal(store, { proposalId: p.id, decision: 'approved', authorId: 'u' }, deps, SIGNING),
    ).rejects.toBeInstanceOf(ProposalAlreadyDecidedError);
  });

  it('records the decision even when signing is unavailable (no human claim)', async () => {
    const p = await seed(store);
    const result = await decideProposal(
      store,
      { proposalId: p.id, decision: 'approved', authorId: 'u' },
      deps,
      null,
    );
    expect(result.humanClaimId).toBeNull();
    expect((await store.getSemanticProposal(p.id))!.status).toBe('approved');
  });
});

describe('overrideRates', () => {
  it('computes (rejected + edited approvals) / total queued per criterion+model', () => {
    const base: SemanticProposalRecord = {
      id: '',
      repoId: REPO,
      installationId: 7,
      claimId: '',
      subjectKey: SUBJECT,
      criterion: '1.1.1',
      path: 'p',
      locator: 'l',
      altText: 'a',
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
    const rows: SemanticProposalRecord[] = [
      { ...base, id: '1', status: 'approved', editedValue: null }, // clean approve
      { ...base, id: '2', status: 'approved', editedValue: 'fixed' }, // edited → override
      { ...base, id: '3', status: 'rejected' }, // override
      { ...base, id: '4', status: 'queued' }, // pending
    ];
    const [r] = overrideRates(rows);
    expect(r).toMatchObject({ criterion: '1.1.1', model: 'alt-text-agent/1', queued: 4, decided: 3, overrides: 2 });
    expect(r.rate).toBeCloseTo(0.5);
  });
});

describe('calibrationReadiness', () => {
  const BASE: SemanticProposalRecord = {
    id: '',
    repoId: REPO,
    installationId: 7,
    claimId: '',
    subjectKey: SUBJECT,
    criterion: '1.1.1',
    path: 'p',
    locator: 'l',
    altText: 'a',
    rationale: '',
    confidence: 0.8,
    selfReportedConfidence: 0.8,
    diff: null,
    model: 'alt-text-agent/1',
    status: 'approved',
    decidedBy: 'u',
    editedValue: null,
    createdAt: AT,
    decidedAt: AT,
  };
  const dayMs = 86_400_000;
  // Build `n` decided proposals spanning `spanDays`, the first `overrides` of them rejections.
  function decisions(n: number, overrides: number, spanDays: number): SemanticProposalRecord[] {
    const start = Date.parse('2026-01-01T00:00:00Z');
    return Array.from({ length: n }, (_, i) => ({
      ...BASE,
      id: `d${i}`,
      status: i < overrides ? ('rejected' as const) : ('approved' as const),
      decidedAt: new Date(start + (n <= 1 ? 0 : Math.round((i * spanDays * dayMs) / (n - 1)))).toISOString(),
    }));
  }

  it('is eligible when the rate is durably low over enough decisions and span', () => {
    const [c] = calibrationReadiness(decisions(60, 3, 40)); // 5% over 60 decisions, 40 days
    expect(c).toMatchObject({ criterion: '1.1.1', model: 'alt-text-agent/1', decided: 60, overrides: 3 });
    expect(c.rate).toBeCloseTo(0.05);
    expect(c.spanDays).toBe(40);
    expect(c.readiness).toBe('eligible');
  });

  it('flags insufficient sample below the decision floor', () => {
    expect(calibrationReadiness(decisions(10, 0, 40))[0].readiness).toBe('insufficient-sample');
  });

  it('flags insufficient span when enough decisions land too close together', () => {
    expect(calibrationReadiness(decisions(60, 0, 5))[0].readiness).toBe('insufficient-span');
  });

  it('flags rate-too-high when the override rate clears the bar', () => {
    // 12 overrides / 60 = 20% > 10%, with enough sample and span
    expect(calibrationReadiness(decisions(60, 12, 40))[0].readiness).toBe('rate-too-high');
  });

  it('ignores still-queued proposals and needs no clock', () => {
    const rows = [...decisions(60, 3, 40), { ...BASE, id: 'q', status: 'queued' as const, decidedAt: null }];
    const [c] = calibrationReadiness(rows);
    expect(c.decided).toBe(60); // the queued one does not count
    expect(c.readiness).toBe('eligible');
  });

  it('honors an injected bar', () => {
    const bar = { maxOverrideRate: 0.5, minDecided: 2, minSpanDays: 0 };
    expect(calibrationReadiness(decisions(2, 1, 0), bar)[0].readiness).toBe('eligible');
    expect(T_CALIBRATION_BAR.minDecided).toBe(50); // default stays conservative
  });
});
