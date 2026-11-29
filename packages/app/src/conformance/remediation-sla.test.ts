import { describe, it, expect, beforeEach } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import { MemoryStore } from '../db/memory-store.js';
import { writeClaims, type ClaimDraft } from './ledger.js';
import { pageSubjectKey, type ClaimMethod, type ClaimState, type PublicKeyring } from './claim.js';
import {
  detectSlaIncident,
  slaIncidents,
  slaWindowMsFromEnv,
  DEFAULT_SLA_WINDOW_DAYS,
} from './remediation-sla.js';

const DAY_MS = 86_400_000;
const WINDOW = 7 * DAY_MS;
const NOW = new Date('2026-02-01T00:00:00Z');

// A minimal criterion series: [state, method?] entries at t0, t1, … spaced a day.
type Step = { state: ClaimState; method?: ClaimMethod; confidence?: number };
function series(steps: Step[], criterion = '1.1.1') {
  return steps.map((s, i) => ({
    criterion,
    state: s.state,
    method: s.method ?? (s.state === 'human-reviewed' ? 'human' : 'deterministic'),
    confidence: s.confidence ?? 1,
    assertedAt: new Date(Date.parse('2026-01-01T00:00:00Z') + i * DAY_MS).toISOString(),
  }));
}

describe('detectSlaIncident', () => {
  it('no incident while the pair is still covered', () => {
    expect(detectSlaIncident('s', '1.1.1', series([{ state: 'pass' }]), NOW, WINDOW)).toBeNull();
  });

  it('no incident for a standing failure from genesis (never covered)', () => {
    expect(detectSlaIncident('s', '1.1.1', series([{ state: 'fail' }, { state: 'fail' }]), NOW, WINDOW)).toBeNull();
  });

  it('a covered pair that regressed and is still failing within the window is open', () => {
    // pass at t0, fail at t1 (2026-01-02); now is well before the +7d deadline.
    const now = new Date('2026-01-05T00:00:00Z');
    const inc = detectSlaIncident('s', '1.1.1', series([{ state: 'pass' }, { state: 'fail' }]), now, WINDOW);
    expect(inc).toMatchObject({ status: 'open', detectedAt: '2026-01-02T00:00:00.000Z', remediatedAt: null });
    expect(inc?.deadline).toBe('2026-01-09T00:00:00.000Z');
  });

  it('breaches once the window elapses with no fix', () => {
    const inc = detectSlaIncident('s', '1.1.1', series([{ state: 'pass' }, { state: 'fail' }]), NOW, WINDOW);
    expect(inc?.status).toBe('breached');
  });

  it('human-reviewed → fail also regresses (not just pass → fail)', () => {
    const inc = detectSlaIncident('s', '1.1.1', series([{ state: 'human-reviewed' }, { state: 'fail' }]), NOW, WINDOW);
    expect(inc).toMatchObject({ status: 'breached' });
  });

  it('a semantic pass → fail is NOT a warranted regression (below floor)', () => {
    const steps = series([{ state: 'pass', method: 'semantic', confidence: 0.8 }, { state: 'fail' }]);
    expect(detectSlaIncident('s', '1.1.1', steps, NOW, WINDOW)).toBeNull();
  });

  it('remediated inside the window → remediated-in-time', () => {
    // pass t0, fail t1, pass t2 (1 day later) → within 7d.
    const inc = detectSlaIncident(
      's',
      '1.1.1',
      series([{ state: 'pass' }, { state: 'fail' }, { state: 'pass' }]),
      NOW,
      WINDOW,
    );
    expect(inc).toMatchObject({ status: 'remediated-in-time', remediatedAt: '2026-01-03T00:00:00.000Z' });
  });

  it('remediated after the window → remediated-late', () => {
    // pass t0, fail t1, then pass 10 days after detection.
    const steps = [
      { criterion: '1.1.1', state: 'pass' as const, method: 'deterministic' as const, confidence: 1, assertedAt: '2026-01-01T00:00:00Z' },
      { criterion: '1.1.1', state: 'fail' as const, method: 'deterministic' as const, confidence: 1, assertedAt: '2026-01-02T00:00:00Z' },
      { criterion: '1.1.1', state: 'pass' as const, method: 'deterministic' as const, confidence: 1, assertedAt: '2026-01-15T00:00:00Z' },
    ];
    expect(detectSlaIncident('s', '1.1.1', steps, NOW, WINDOW)?.status).toBe('remediated-late');
  });

  it('a covered → not-evaluated → fail path lost coverage first (no incident)', () => {
    const steps = series([{ state: 'pass' }, { state: 'not-evaluated' }, { state: 'fail' }]);
    expect(detectSlaIncident('s', '1.1.1', steps, NOW, WINDOW)).toBeNull();
  });
});

describe('slaWindowMsFromEnv', () => {
  it('defaults to the placeholder window', () => {
    expect(slaWindowMsFromEnv({})).toBe(DEFAULT_SLA_WINDOW_DAYS * DAY_MS);
  });
  it('honors SLA_WINDOW_DAYS', () => {
    expect(slaWindowMsFromEnv({ SLA_WINDOW_DAYS: '3' })).toBe(3 * DAY_MS);
  });
  it('falls back to the default for a non-positive or junk value', () => {
    expect(slaWindowMsFromEnv({ SLA_WINDOW_DAYS: '0' })).toBe(DEFAULT_SLA_WINDOW_DAYS * DAY_MS);
    expect(slaWindowMsFromEnv({ SLA_WINDOW_DAYS: 'soon' })).toBe(DEFAULT_SLA_WINDOW_DAYS * DAY_MS);
  });
});

describe('slaIncidents — end-to-end over a signed ledger', () => {
  const kp = generateKeyPairSync('ed25519');
  const PEM = kp.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
  const PUB = kp.publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const KEY_ID = 'conformance-2026';
  const RING: PublicKeyring = { [KEY_ID]: PUB };
  const SUBJECT = pageSubjectKey(7, 'src/index.html');

  function pageClaim(state: ClaimState, assertedAt: string): ClaimDraft {
    return {
      body: {
        subjectKind: 'page',
        subjectKey: SUBJECT,
        criterion: '1.1.1',
        wcagVersion: '2.2',
        level: 'A',
        state,
        method: 'deterministic',
        confidence: 1,
        assertedBy: 'scanner@axe-core/4.9.1',
        assertedAt,
      },
      evidence: { type: 'scan', producerVersion: 'axe-core/4.9.1', blob: { at: assertedAt, state } },
    };
  }

  let store: MemoryStore;
  beforeEach(() => {
    store = new MemoryStore();
  });

  it('surfaces a page-subject regression as a breached incident', async () => {
    await writeClaims({ store, drafts: [pageClaim('pass', '2026-01-01T00:00:00Z')], signingKeyPem: PEM, keyId: KEY_ID });
    await writeClaims({ store, drafts: [pageClaim('fail', '2026-01-02T00:00:00Z')], signingKeyPem: PEM, keyId: KEY_ID });
    const incidents = await slaIncidents(store, RING, undefined, NOW, WINDOW);
    expect(incidents).toHaveLength(1);
    expect(incidents[0]).toMatchObject({ subjectKey: SUBJECT, criterion: '1.1.1', status: 'breached' });
  });

  it('reports nothing while the page still passes', async () => {
    await writeClaims({ store, drafts: [pageClaim('pass', '2026-01-01T00:00:00Z')], signingKeyPem: PEM, keyId: KEY_ID });
    expect(await slaIncidents(store, RING, undefined, NOW, WINDOW)).toEqual([]);
  });
});
