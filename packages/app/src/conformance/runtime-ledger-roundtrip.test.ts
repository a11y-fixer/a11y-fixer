// #151 — consolidation proof that every runtime sensor's signed claim round-trips
// through the ledger. Each per-sensor *-derive.ts has its own unit test for the
// draft shape; this suite closes the issue's second acceptance criterion
// (`verifyLedger` round-trips the new claims) by driving each real derive producer,
// signing the drafts via `writeClaims`, and asserting `verifyLedger` returns
// {ok:true} — then that tampering makes it fail CLOSED. Covers all five live
// runtime SCs: 4.1.3 (flow), 2.4.7, 2.4.3, 2.1.2, 1.4.11 (page).
import { describe, it, expect } from 'vitest';
import { generateKeyPairSync } from 'node:crypto';
import {
  hashContent,
  EMPTY_TEXT_HASH,
  type RouteChangeFacts,
} from '@a11y-fixer/core';
import type {
  FocusVisibleFacts,
  FocusOrderFacts,
  KeyboardTrapFacts,
  NonTextContrastFacts,
} from '@a11y-fixer/core/sensor';
import { MemoryStore } from '../db/memory-store.js';
import { writeClaims, verifyLedger, type ClaimDraft } from './ledger.js';
import {
  flowSubjectKeyForName,
  pageSubjectKey,
  type PublicKeyring,
} from './claim.js';
import { sensorDerive, SENSOR_REPORT_SCHEMA, type SensorReport } from './sensor-derive.js';
import {
  focusVisibleDerive,
  FOCUS_VISIBLE_REPORT_SCHEMA,
  type FocusVisibleReport,
} from './focus-visible-derive.js';
import {
  focusOrderDerive,
  FOCUS_ORDER_REPORT_SCHEMA,
  type FocusOrderReport,
} from './focus-order-derive.js';
import {
  noKeyboardTrapDerive,
  NO_KEYBOARD_TRAP_REPORT_SCHEMA,
  type NoKeyboardTrapReport,
} from './no-keyboard-trap-derive.js';
import {
  nonTextContrastDerive,
  NON_TEXT_CONTRAST_REPORT_SCHEMA,
  type NonTextContrastReport,
} from './non-text-contrast-derive.js';

const REPO = 42;
const AT = '2026-02-01T00:00:00Z';

const kp = generateKeyPairSync('ed25519');
const PEM = kp.privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
const PUB = kp.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const KEY_ID = 'conformance-2026';
const RING: PublicKeyring = { [KEY_ID]: PUB };

const write = (store: MemoryStore, drafts: ClaimDraft[]) =>
  writeClaims({ store, drafts, signingKeyPem: PEM, keyId: KEY_ID });

// --- Per-sensor fixtures producing one signed-eligible (pass or fail) claim each,
// mirroring the builders in the per-sensor derive tests. ---

/** 4.1.3: a silent route change → runtime fail on a flow subject. */
function sensorDrafts(): { drafts: ClaimDraft[]; subjectKey: string } {
  const facts: RouteChangeFacts = {
    fromLabel: '/a',
    toLabel: '/b',
    settled: true,
    liveRegionsBefore: [],
    liveRegionsAfter: [],
    focusMovedIntoNewContent: false,
  };
  const report: SensorReport = {
    schema: SENSOR_REPORT_SCHEMA,
    engine: 'puppeteer',
    engineVersion: '25.18.1',
    flows: [{ flowName: '/b', criterion: '4.1.3', facts }],
  };
  return { drafts: sensorDerive(report, REPO, AT), subjectKey: flowSubjectKeyForName(REPO, '/b') };
}

/** 2.4.7: a missing focus indicator → runtime fail on a page subject. */
function focusVisibleDrafts(): { drafts: ClaimDraft[]; subjectKey: string } {
  const facts: FocusVisibleFacts = {
    routeLabel: '/app',
    settled: true,
    targets: [
      { sigHash: 'a', hasIndicator: true },
      { sigHash: 'b', hasIndicator: false },
    ],
  };
  const report: FocusVisibleReport = {
    schema: FOCUS_VISIBLE_REPORT_SCHEMA,
    engine: 'puppeteer',
    engineVersion: '25.18.1',
    pages: [{ routeName: '/app', criterion: '2.4.7', facts }],
  };
  return { drafts: focusVisibleDerive(report, REPO, AT), subjectKey: pageSubjectKey(REPO, '/app') };
}

/** 2.4.3: a clean tab order → runtime pass on a page subject. */
function focusOrderDrafts(): { drafts: ClaimDraft[]; subjectKey: string } {
  const facts: FocusOrderFacts = {
    routeLabel: '/app',
    settled: true,
    targets: [
      { sigHash: 'a', x: 0, y: 0, width: 100, height: 20 },
      { sigHash: 'b', x: 0, y: 100, width: 100, height: 20 },
    ],
  };
  const report: FocusOrderReport = {
    schema: FOCUS_ORDER_REPORT_SCHEMA,
    engine: 'puppeteer',
    engineVersion: '25.18.1',
    pages: [{ routeName: '/app', criterion: '2.4.3', facts }],
  };
  return { drafts: focusOrderDerive(report, REPO, AT), subjectKey: pageSubjectKey(REPO, '/app') };
}

/** 2.1.2: focus confined with no escape → runtime fail on a page subject. */
function noKeyboardTrapDrafts(): { drafts: ClaimDraft[]; subjectKey: string } {
  const facts: KeyboardTrapFacts = {
    routeLabel: '/app',
    settled: true,
    focusableCount: 4,
    confinement: { cycleSigHashes: ['a', 'b'], escapedByShiftTab: false, escapedByEscape: false },
  };
  const report: NoKeyboardTrapReport = {
    schema: NO_KEYBOARD_TRAP_REPORT_SCHEMA,
    engine: 'puppeteer',
    engineVersion: '25.18.1',
    pages: [{ routeName: '/app', criterion: '2.1.2', facts }],
  };
  return { drafts: noKeyboardTrapDerive(report, REPO, AT), subjectKey: pageSubjectKey(REPO, '/app') };
}

/** 1.4.11: an element below 3:1 → runtime fail on a page subject (not pass-eligible). */
function nonTextContrastDrafts(): { drafts: ClaimDraft[]; subjectKey: string } {
  const facts: NonTextContrastFacts = {
    routeLabel: '/app',
    settled: true,
    targets: [{ sigHash: 'a', kind: 'control', ratio: 2, meets: false }],
  };
  const report: NonTextContrastReport = {
    schema: NON_TEXT_CONTRAST_REPORT_SCHEMA,
    engine: 'puppeteer',
    engineVersion: '25.18.1',
    pages: [{ routeName: '/app', criterion: '1.4.11', facts }],
  };
  return { drafts: nonTextContrastDerive(report, REPO, AT), subjectKey: pageSubjectKey(REPO, '/app') };
}

const SENSORS: Array<{
  sc: string;
  build: () => { drafts: ClaimDraft[]; subjectKey: string };
  state: 'pass' | 'fail';
}> = [
  { sc: '4.1.3', build: sensorDrafts, state: 'fail' },
  { sc: '2.4.7', build: focusVisibleDrafts, state: 'fail' },
  { sc: '2.4.3', build: focusOrderDrafts, state: 'pass' },
  { sc: '2.1.2', build: noKeyboardTrapDrafts, state: 'fail' },
  { sc: '1.4.11', build: nonTextContrastDrafts, state: 'fail' },
];

describe('runtime sensors → signed ledger round-trip (#151)', () => {
  for (const { sc, build, state } of SENSORS) {
    describe(`${sc}`, () => {
      it(`signs a directly-observed ${state} claim that verifyLedger round-trips clean`, async () => {
        const store = new MemoryStore();
        const { drafts, subjectKey } = build();
        expect(drafts).toHaveLength(1);
        expect(drafts[0].body).toMatchObject({
          criterion: sc,
          method: 'runtime',
          state,
          confidence: 1,
        });
        expect(drafts[0].evidence?.type).toBe('dom-trace');

        const signed = await write(store, drafts);
        expect(signed).toHaveLength(1);
        expect(signed[0].keyId).toBe(KEY_ID);

        expect(await verifyLedger(store, subjectKey, RING)).toEqual({ ok: true, claims: 1 });
      });

      it('fails CLOSED on tampered evidence (hash mismatch)', async () => {
        const store = new MemoryStore();
        const { drafts, subjectKey } = build();
        const [signed] = await write(store, drafts);
        const e = store.evidence.get(signed.evidenceHash!)!;
        e.blob = { tag: 'tampered' }; // same hash key, different content
        expect(await verifyLedger(store, subjectKey, RING)).toMatchObject({
          ok: false,
          reason: 'evidence-mismatch',
          claimId: signed.id,
        });
      });

      it('fails CLOSED on a mutated claim body (id mismatch)', async () => {
        const store = new MemoryStore();
        const { drafts, subjectKey } = build();
        const [signed] = await write(store, drafts);
        store.claims[0].state = signed.state === 'fail' ? 'pass' : 'fail'; // flip in place
        expect(await verifyLedger(store, subjectKey, RING)).toMatchObject({
          ok: false,
          reason: 'id-mismatch',
        });
      });
    });
  }

  it('all five sensors cross the warranty floor only when pass/human (fail stays out)', async () => {
    // Sanity: the directly-observed claims above are confidence 1, so a runtime
    // PASS crosses the floor and a runtime FAIL does not — asserted via crossesFloor
    // semantics in warranty-scope.test.ts; here we only confirm the signed outputs
    // carry confidence 1 so that predicate has the input it expects.
    for (const { build } of SENSORS) {
      const store = new MemoryStore();
      const [signed] = await write(store, build().drafts);
      expect(signed.confidence).toBe(1);
      expect(signed.method).toBe('runtime');
    }
  });
});
