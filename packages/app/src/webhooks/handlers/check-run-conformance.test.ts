import { describe, expect, it } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { MemoryStore } from '../../db/memory-store.js';
import { handleCheckRun } from './check-run.js';
import { verifyLedger } from '../../conformance/ledger.js';
import { pageSubjectKey, componentSubjectKey, type PublicKeyring } from '../../conformance/claim.js';
import { SEMANTIC_PROPOSAL_SCHEMA } from '@a11y-fixer/core/semantic';
import type { CheckRunEvent } from '../events.js';

const kp = generateKeyPairSync('ed25519');
const PEM = kp.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const PUB = kp.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const KEY_ID = 'conformance-2026';
const RING: PublicKeyring = { [KEY_ID]: PUB };
const CONF = { signingKeyPem: PEM, keyId: KEY_ID };

const repository = { id: 42, full_name: 'acme/web', private: false, default_branch: 'main' };

function event(text: string | undefined): CheckRunEvent {
  return {
    action: 'completed',
    installation: { id: 100 },
    repository,
    check_run: {
      id: 9001,
      name: 'a11y-fixer',
      head_sha: 'abc123',
      status: 'completed',
      conclusion: 'failure',
      completed_at: '2026-01-02T03:04:05Z',
      output: text === undefined ? { annotations_count: 1 } : { annotations_count: 1, text },
      pull_requests: [{ number: 7 }],
    },
  };
}

function contractV2(over: Record<string, unknown> = {}): string {
  return JSON.stringify({
    schema: 'a11y-fixer.scan/2',
    sha: 'abc123',
    engine: 'axe-core',
    engineVersion: '4.9.1',
    scanPath: 'html',
    mode: 'check',
    conclusion: 'failure',
    counts: { critical: 1, serious: 0, moderate: 0, minor: 0, total: 1 },
    truncated: false,
    violations: [
      { id: 'image-alt', wcagId: '1.1.1', impact: 'critical', description: 'alt', helpUrl: 'h', locations: [{ path: 'src/a.html', line: 3 }] },
    ],
    ...over,
  });
}

describe('handleCheckRun — conformance ledger wiring', () => {
  it('appends signed claims from a v2 contract, and the chain verifies', async () => {
    const store = new MemoryStore();
    await handleCheckRun(event(contractV2()), store, () => new Date('2026-01-02T03:04:05Z'), CONF);

    // a.html: a 1.1.1 fail + passes for the html pass-eligible criteria (1.4.2, 3.1.1).
    const subject = pageSubjectKey(42, 'src/a.html');
    const claims = await store.listClaims(subject);
    const byState = (s: string) => claims.filter(c => c.state === s).map(c => c.criterion).sort();
    expect(byState('fail')).toEqual(['1.1.1']);
    expect(byState('pass')).toEqual(['1.4.2', '3.1.1']);
    expect(claims.every(c => c.method === 'deterministic' && c.confidence === 1)).toBe(true);
    expect(await verifyLedger(store, subject, RING)).toEqual({ ok: true, claims: 3 });
  });

  it('writes the scan rows AND the claims (ledger does not replace existing ingestion)', async () => {
    const store = new MemoryStore();
    await handleCheckRun(event(contractV2()), store, () => new Date(), CONF);
    expect(store.scans.has(9001)).toBe(true);
    expect(store.claims.length).toBeGreaterThan(0);
  });

  it('a v1 contract yields fail-only claims (no pass without engine/path)', async () => {
    const store = new MemoryStore();
    const v1 = JSON.stringify({
      schema: 'a11y-fixer.scan/1',
      counts: { critical: 1, serious: 0, moderate: 0, minor: 0, total: 1 },
      truncated: false,
      violations: [
        { id: 'image-alt', wcagId: '1.1.1', impact: 'critical', description: 'a', helpUrl: 'h', locations: [{ path: 'src/a.html', line: 3 }] },
      ],
    });
    await handleCheckRun(event(v1), store, () => new Date(), CONF);
    expect(store.claims.some(c => c.state === 'pass')).toBe(false);
    expect(store.claims.some(c => c.state === 'fail')).toBe(true);
  });

  it('writes no claims when no conformance config is supplied', async () => {
    const store = new MemoryStore();
    await handleCheckRun(event(contractV2()), store); // no conf arg
    expect(store.claims.length).toBe(0);
    expect(store.scans.has(9001)).toBe(true); // ingestion still happened
  });

  it('re-delivering the same completed run does not duplicate claims', async () => {
    const store = new MemoryStore();
    const now = () => new Date('2026-01-02T03:04:05Z');
    await handleCheckRun(event(contractV2()), store, now, CONF);
    const after = store.claims.length;
    await handleCheckRun(event(contractV2()), store, now, CONF);
    expect(store.claims.length).toBe(after); // content-addressed idempotency
  });
});

function semanticEvent(proposals: unknown[]): CheckRunEvent {
  return {
    action: 'completed',
    installation: { id: 100 },
    repository,
    check_run: {
      id: 9100,
      name: 'a11y-fixer-semantic',
      head_sha: 'abc123',
      status: 'completed',
      conclusion: 'neutral',
      completed_at: '2026-01-02T03:04:05Z',
      output: { annotations_count: 0, text: JSON.stringify({ schema: SEMANTIC_PROPOSAL_SCHEMA, agent: 'alt-text-agent', agentVersion: '1', proposals }) },
      pull_requests: [{ number: 7 }],
    },
  };
}

function altProposal(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    path: 'src/P.tsx',
    locator: 'line:12',
    altText: 'A model wearing the spring jacket outdoors',
    confidence: 0.82,
    rationale: 'product section',
    context: '<section class="product"><h2>Spring jacket</h2><img src="jacket.jpg"></section>',
    filename: 'jacket.jpg',
    diff: '- a\n+ b',
    ...over,
  };
}

describe('handleCheckRun — semantic alt-text producer + approval queue', () => {
  it('appends a semantic claim and queues a proposal that clears the threshold', async () => {
    const store = new MemoryStore();
    await handleCheckRun(semanticEvent([altProposal()]), store, () => new Date('2026-01-02T03:04:05Z'), CONF);

    const subject = componentSubjectKey(42, 'src/P.tsx', 'line:12');
    const claims = await store.listClaims(subject);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ method: 'semantic', state: 'pass' });
    expect(claims[0].confidence).toBeLessThan(1);

    const queued = await store.listSemanticProposalsByInstallation(100, 'queued');
    expect(queued).toHaveLength(1);
    expect(queued[0]).toMatchObject({ claimId: claims[0].id, altText: altProposal().altText, status: 'queued' });
  });

  it('collapses two proposals for the same (path,locator) node into one claim + one queue row', async () => {
    // An untrusted report (A9) carries two claim-producing proposals for the SAME node.
    // Pre-fix this collapsed last-wins: proposal A's queue row was stamped with claim B's
    // id. First-wins dedup emits exactly one claim and one correctly-correlated queue row.
    const store = new MemoryStore();
    await handleCheckRun(
      semanticEvent([
        altProposal({ altText: 'First description', confidence: 0.8 }),
        altProposal({ altText: 'Second description, same node', confidence: 0.9 }),
      ]),
      store,
      () => new Date('2026-01-02T03:04:05Z'),
      CONF,
    );

    const subject = componentSubjectKey(42, 'src/P.tsx', 'line:12');
    const claims = await store.listClaims(subject);
    expect(claims).toHaveLength(1);

    const queued = await store.listSemanticProposalsByInstallation(100, 'queued');
    expect(queued).toHaveLength(1);
    expect(queued[0].claimId).toBe(claims[0].id); // correctly correlated, not mis-stamped
    expect(queued[0].altText).toBe('First description'); // first-wins
  });

  it('claims a below-threshold proposal but does NOT queue it', async () => {
    const store = new MemoryStore();
    await handleCheckRun(semanticEvent([altProposal({ confidence: 0.2 })]), store, () => new Date(), CONF);
    expect(store.claims.filter(c => c.method === 'semantic')).toHaveLength(1);
    expect(await store.listSemanticProposalsByInstallation(100)).toHaveLength(0);
  });

  it('is idempotent: a redelivered report neither duplicates the claim nor the queue row', async () => {
    const store = new MemoryStore();
    const now = () => new Date('2026-01-02T03:04:05Z');
    await handleCheckRun(semanticEvent([altProposal()]), store, now, CONF);
    await handleCheckRun(semanticEvent([altProposal()]), store, now, CONF);
    expect(store.claims.filter(c => c.method === 'semantic')).toHaveLength(1);
    expect(await store.listSemanticProposalsByInstallation(100)).toHaveLength(1);
  });

  it('writes nothing without conformance config (no signing key)', async () => {
    const store = new MemoryStore();
    await handleCheckRun(semanticEvent([altProposal()]), store); // no conf arg
    expect(store.claims).toHaveLength(0);
    expect(await store.listSemanticProposalsByInstallation(100)).toHaveLength(0);
  });
});

function keyboardTrapEvent(
  pages: Array<Record<string, unknown>>,
): CheckRunEvent {
  return {
    action: 'completed',
    installation: { id: 100 },
    repository,
    check_run: {
      id: 9200,
      name: 'a11y-fixer-no-keyboard-trap',
      head_sha: 'abc123',
      status: 'completed',
      conclusion: 'neutral',
      completed_at: '2026-01-02T03:04:05Z',
      output: {
        annotations_count: 0,
        text: JSON.stringify({
          schema: 'a11y-fixer.no-keyboard-trap/1',
          sha: 'abc123',
          prNumber: 7,
          engine: 'puppeteer',
          engineVersion: '25.18.1',
          pages,
        }),
      },
      pull_requests: [{ number: 7 }],
    },
  };
}

const trapPage = (routeName: string, facts: Record<string, unknown>) => ({
  routeName,
  criterion: '2.1.2',
  facts,
});

describe('handleCheckRun — no-keyboard-trap runtime producer (2.1.2)', () => {
  it('re-judges facts and appends a signed runtime pass that verifies', async () => {
    const store = new MemoryStore();
    await handleCheckRun(
      keyboardTrapEvent([
        trapPage('/app', { routeLabel: '/app', settled: true, focusableCount: 3, confinement: null }),
      ]),
      store,
      () => new Date('2026-01-02T03:04:05Z'),
      CONF,
    );
    const subject = pageSubjectKey(42, '/app');
    const claims = await store.listClaims(subject);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ criterion: '2.1.2', method: 'runtime', state: 'pass', confidence: 1 });
    expect(await verifyLedger(store, subject, RING)).toEqual({ ok: true, claims: 1 });
  });

  it('mints a fail when focus is confined with no keyboard escape', async () => {
    const store = new MemoryStore();
    await handleCheckRun(
      keyboardTrapEvent([
        trapPage('/trap', {
          routeLabel: '/trap',
          settled: true,
          focusableCount: 4,
          confinement: { cycleSigHashes: ['a', 'b'], escapedByShiftTab: false, escapedByEscape: false },
        }),
      ]),
      store,
      () => new Date('2026-01-02T03:04:05Z'),
      CONF,
    );
    const claims = await store.listClaims(pageSubjectKey(42, '/trap'));
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ criterion: '2.1.2', state: 'fail' });
  });

  it('writes nothing without conformance config, and rejects a malformed report', async () => {
    const store = new MemoryStore();
    await handleCheckRun(
      keyboardTrapEvent([trapPage('/app', { routeLabel: '/app', settled: true, focusableCount: 1, confinement: null })]),
      store,
    ); // no conf arg
    expect(store.claims).toHaveLength(0);

    // Malformed facts (A9): a forged confinement shape drops the page → no claim.
    await handleCheckRun(
      keyboardTrapEvent([trapPage('/bad', { routeLabel: '/bad', settled: true, focusableCount: 1, confinement: { cycleSigHashes: [1] } })]),
      store,
      () => new Date('2026-01-02T03:04:05Z'),
      CONF,
    );
    expect(store.claims).toHaveLength(0);
  });
});

function focusOrderEvent(pages: Array<Record<string, unknown>>): CheckRunEvent {
  return {
    action: 'completed',
    installation: { id: 100 },
    repository,
    check_run: {
      id: 9300,
      name: 'a11y-fixer-focus-order',
      head_sha: 'abc123',
      status: 'completed',
      conclusion: 'neutral',
      completed_at: '2026-01-02T03:04:05Z',
      output: {
        annotations_count: 0,
        text: JSON.stringify({
          schema: 'a11y-fixer.focus-order/1',
          sha: 'abc123',
          prNumber: 7,
          engine: 'puppeteer',
          engineVersion: '25.18.1',
          pages,
        }),
      },
      pull_requests: [{ number: 7 }],
    },
  };
}

const orderTarget = (sigHash: string, y: number) => ({ sigHash, x: 0, y, width: 10, height: 10 });

describe('handleCheckRun — focus-order runtime producer (2.4.3)', () => {
  it('re-judges facts and appends a signed runtime pass that verifies', async () => {
    const store = new MemoryStore();
    await handleCheckRun(
      focusOrderEvent([
        {
          routeName: '/app',
          criterion: '2.4.3',
          facts: {
            routeLabel: '/app',
            settled: true,
            targets: [orderTarget('a', 0), orderTarget('b', 50), orderTarget('c', 100)],
          },
        },
      ]),
      store,
      () => new Date('2026-01-02T03:04:05Z'),
      CONF,
    );
    const subject = pageSubjectKey(42, '/app');
    const claims = await store.listClaims(subject);
    expect(claims).toHaveLength(1);
    expect(claims[0]).toMatchObject({ criterion: '2.4.3', method: 'runtime', confidence: 1 });
    expect(await verifyLedger(store, subject, RING)).toEqual({ ok: true, claims: 1 });
  });

  it('writes nothing without conformance config, and rejects a malformed report', async () => {
    const store = new MemoryStore();
    await handleCheckRun(focusOrderEvent([{ routeName: '/app', criterion: '2.4.3', facts: { routeLabel: '/app', settled: true, targets: [] } }]), store); // no conf
    expect(store.claims).toHaveLength(0);
    await handleCheckRun(
      focusOrderEvent([{ routeName: '/bad', criterion: '2.4.3', facts: { routeLabel: '/bad', settled: true, targets: [{ sigHash: 1 }] } }]),
      store,
      () => new Date('2026-01-02T03:04:05Z'),
      CONF,
    );
    expect(store.claims).toHaveLength(0);
  });
});
