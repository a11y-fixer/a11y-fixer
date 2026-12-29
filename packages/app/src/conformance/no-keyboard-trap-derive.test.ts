import { describe, it, expect } from 'vitest';
import type { KeyboardTrapFacts } from '@a11y-fixer/core/sensor';
import {
  parseNoKeyboardTrapReport,
  noKeyboardTrapDerive,
  NO_KEYBOARD_TRAP_REPORT_SCHEMA,
  type NoKeyboardTrapReport,
} from './no-keyboard-trap-derive.js';
import { pageSubjectKey } from './claim.js';

const REPO = 42;
const AT = '2026-02-01T00:00:00Z';

function facts(partial: Partial<KeyboardTrapFacts> = {}): KeyboardTrapFacts {
  return { routeLabel: '/app', settled: true, focusableCount: 3, confinement: null, ...partial };
}
const trapped = (partial: Partial<KeyboardTrapFacts> = {}): KeyboardTrapFacts =>
  facts({
    focusableCount: 4,
    confinement: { cycleSigHashes: ['a', 'b'], escapedByShiftTab: false, escapedByEscape: false },
    ...partial,
  });

function report(pages: NoKeyboardTrapReport['pages']): NoKeyboardTrapReport {
  return {
    schema: NO_KEYBOARD_TRAP_REPORT_SCHEMA,
    engine: 'puppeteer',
    engineVersion: '25.18.1',
    pages,
  };
}

describe('noKeyboardTrapDerive — server-side judging', () => {
  it('emits a runtime pass (2.1.2 is runtime-pass-eligible) with a dom-trace blob', () => {
    const drafts = noKeyboardTrapDerive(
      report([{ routeName: '/app', criterion: '2.1.2', facts: facts() }]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].body).toMatchObject({
      subjectKind: 'page',
      subjectKey: pageSubjectKey(REPO, '/app'),
      criterion: '2.1.2',
      method: 'runtime',
      state: 'pass',
      confidence: 1,
      level: 'A',
      assertedBy: 'no-keyboard-trap-sensor@puppeteer/25.18.1',
      assertedAt: AT,
    });
    expect(drafts[0].evidence?.type).toBe('dom-trace');
  });

  it('emits a fail when focus is confined with no keyboard escape', () => {
    const drafts = noKeyboardTrapDerive(
      report([{ routeName: '/app', criterion: '2.1.2', facts: trapped() }]),
      REPO,
      AT,
    );
    expect(drafts[0].body.state).toBe('fail');
    expect(drafts[0].evidence?.type).toBe('dom-trace');
  });

  it('passes a confined subset that released on Escape', () => {
    const drafts = noKeyboardTrapDerive(
      report([{ routeName: '/app', criterion: '2.1.2', facts: trapped({ confinement: { cycleSigHashes: ['a'], escapedByShiftTab: false, escapedByEscape: true } }) }]),
      REPO,
      AT,
    );
    expect(drafts[0].body.state).toBe('pass');
  });

  it('not-evaluated carries no evidence (empty page / unsettled)', () => {
    const drafts = noKeyboardTrapDerive(
      report([{ routeName: '/app', criterion: '2.1.2', facts: facts({ focusableCount: 0 }) }]),
      REPO,
      AT,
    );
    expect(drafts[0].body.state).toBe('not-evaluated');
    expect(drafts[0].evidence).toBeNull();
  });

  it('re-judges from facts — a forged escape flag cannot mint a pass (A9, backend decides)', () => {
    // The driver omitted escape flags on a genuine trap; backend judges fail.
    const drafts = noKeyboardTrapDerive(
      report([{ routeName: '/app', criterion: '2.1.2', facts: trapped() }]),
      REPO,
      AT,
    );
    expect(drafts[0].body.state).toBe('fail');
  });

  it('ignores a page claiming a criterion the sensor is not pinned to', () => {
    expect(
      noKeyboardTrapDerive(report([{ routeName: '/app', criterion: '2.4.7', facts: facts() }]), REPO, AT),
    ).toHaveLength(0);
  });

  it('falls back to a bare producer id when engine provenance is absent', () => {
    const drafts = noKeyboardTrapDerive(
      { schema: NO_KEYBOARD_TRAP_REPORT_SCHEMA, engine: null, engineVersion: null, pages: [
        { routeName: '/app', criterion: '2.1.2', facts: facts() },
      ] },
      REPO,
      AT,
    );
    expect(drafts[0].body.assertedBy).toBe('no-keyboard-trap-sensor');
  });

  it('first-wins dedup: two reports for the same page collapse to one claim', () => {
    const drafts = noKeyboardTrapDerive(
      report([
        { routeName: '/app', criterion: '2.1.2', facts: facts() },
        { routeName: '/app', criterion: '2.1.2', facts: trapped() },
      ]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
  });

  it('A5 determinism: identical facts twice → identical evidence blob', () => {
    const f = trapped({ confinement: { cycleSigHashes: ['c', 'a', 'b'], escapedByShiftTab: false, escapedByEscape: false } });
    const one = noKeyboardTrapDerive(report([{ routeName: '/app', criterion: '2.1.2', facts: f }]), REPO, AT);
    const two = noKeyboardTrapDerive(report([{ routeName: '/app', criterion: '2.1.2', facts: f }]), REPO, AT);
    expect(JSON.stringify(one[0].evidence?.blob)).toBe(JSON.stringify(two[0].evidence?.blob));
  });
});

describe('parseNoKeyboardTrapReport — A9 ingest validation', () => {
  it('rejects wrong schema and non-JSON', () => {
    expect(parseNoKeyboardTrapReport(JSON.stringify({ schema: 'nope', pages: [] }))).toBeNull();
    expect(parseNoKeyboardTrapReport('{not json')).toBeNull();
  });

  it('drops a page with malformed facts but keeps valid ones', () => {
    const raw = JSON.stringify({
      schema: NO_KEYBOARD_TRAP_REPORT_SCHEMA,
      engine: 'puppeteer',
      engineVersion: '25.18.1',
      pages: [
        { routeName: '/bad', criterion: '2.1.2', facts: { settled: 'yes' } }, // malformed
        { routeName: '/good', criterion: '2.1.2', facts: facts() },
      ],
    });
    expect(parseNoKeyboardTrapReport(raw)?.pages.map(p => p.routeName)).toEqual(['/good']);
  });

  it('drops a page whose routeName/criterion is not a string', () => {
    const raw = JSON.stringify({
      schema: NO_KEYBOARD_TRAP_REPORT_SCHEMA,
      pages: [
        null, // non-object page entry
        'nope', // non-object page entry
        { routeName: 123, criterion: '2.1.2', facts: facts() }, // non-string routeName
        { routeName: '/ok', criterion: '2.1.2', facts: facts() },
      ],
    });
    expect(parseNoKeyboardTrapReport(raw)?.pages.map(p => p.routeName)).toEqual(['/ok']);
  });

  it('rejects a confinement of the wrong shape', () => {
    const raw = JSON.stringify({
      schema: NO_KEYBOARD_TRAP_REPORT_SCHEMA,
      pages: [
        { routeName: '/x', criterion: '2.1.2', facts: { ...facts(), confinement: { cycleSigHashes: [1] } } },
      ],
    });
    expect(parseNoKeyboardTrapReport(raw)?.pages).toEqual([]);
  });
});
