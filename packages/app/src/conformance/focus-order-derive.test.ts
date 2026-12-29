import { describe, it, expect } from 'vitest';
import type { FocusOrderFacts, FocusOrderTarget } from '@a11y-fixer/core/sensor';
import {
  parseFocusOrderReport,
  focusOrderDerive,
  FOCUS_ORDER_REPORT_SCHEMA,
  type FocusOrderReport,
} from './focus-order-derive.js';
import { pageSubjectKey } from './claim.js';

const REPO = 42;
const AT = '2026-02-01T00:00:00Z';

const at = (y: number, over: Partial<FocusOrderTarget> = {}): FocusOrderTarget => ({
  sigHash: 'h',
  x: 0,
  y,
  width: 100,
  height: 20,
  ...over,
});

function facts(partial: Partial<FocusOrderFacts> = {}): FocusOrderFacts {
  return { routeLabel: '/app', settled: true, targets: [at(0), at(100)], ...partial };
}

function report(pages: FocusOrderReport['pages']): FocusOrderReport {
  return { schema: FOCUS_ORDER_REPORT_SCHEMA, engine: 'puppeteer', engineVersion: '25.18.1', pages };
}

describe('focusOrderDerive — server-side judging', () => {
  it('emits a runtime pass (2.4.3 is runtime-pass-eligible, level A) with a dom-trace blob', () => {
    const drafts = focusOrderDerive(
      report([{ routeName: '/app', criterion: '2.4.3', facts: facts() }]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].body).toMatchObject({
      subjectKind: 'page',
      subjectKey: pageSubjectKey(REPO, '/app'),
      criterion: '2.4.3',
      method: 'runtime',
      state: 'pass',
      confidence: 1,
      level: 'A',
      assertedBy: 'focus-order-sensor@puppeteer/25.18.1',
      assertedAt: AT,
    });
    expect(drafts[0].evidence?.type).toBe('dom-trace');
  });

  it('emits a fail when the tab order meaningfully regresses the visual order', () => {
    const f = facts({ targets: [at(0), at(300), at(100)] }); // one back-jump / 2 transitions
    const drafts = focusOrderDerive(report([{ routeName: '/app', criterion: '2.4.3', facts: f }]), REPO, AT);
    expect(drafts[0].body.state).toBe('fail');
    expect(drafts[0].evidence?.type).toBe('dom-trace');
  });

  it('not-evaluated carries no evidence (unsettled / <2 targets)', () => {
    const drafts = focusOrderDerive(
      report([{ routeName: '/app', criterion: '2.4.3', facts: facts({ targets: [at(0)] }) }]),
      REPO,
      AT,
    );
    expect(drafts[0].body.state).toBe('not-evaluated');
    expect(drafts[0].evidence).toBeNull();
  });

  it('re-judges from facts — a forged order flips the verdict (A9, backend decides)', () => {
    const forged = facts({ targets: [at(0), at(500), at(50)] });
    const drafts = focusOrderDerive(report([{ routeName: '/app', criterion: '2.4.3', facts: forged }]), REPO, AT);
    expect(drafts[0].body.state).toBe('fail');
  });

  it('ignores a page claiming a criterion the sensor is not pinned to', () => {
    expect(
      focusOrderDerive(report([{ routeName: '/app', criterion: '2.4.7', facts: facts() }]), REPO, AT),
    ).toHaveLength(0);
  });

  it('first-wins dedup: two reports for the same page collapse to one claim', () => {
    const drafts = focusOrderDerive(
      report([
        { routeName: '/app', criterion: '2.4.3', facts: facts() },
        { routeName: '/app', criterion: '2.4.3', facts: facts({ targets: [at(0), at(300), at(100)] }) },
      ]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
  });

  it('A5 determinism: identical facts twice → identical evidence blob', () => {
    const f = facts({ targets: [at(0), at(100), at(200)] });
    const one = focusOrderDerive(report([{ routeName: '/app', criterion: '2.4.3', facts: f }]), REPO, AT);
    const two = focusOrderDerive(report([{ routeName: '/app', criterion: '2.4.3', facts: f }]), REPO, AT);
    expect(JSON.stringify(one[0].evidence?.blob)).toBe(JSON.stringify(two[0].evidence?.blob));
  });
});

describe('parseFocusOrderReport — A9 ingest validation', () => {
  it('rejects wrong schema and non-JSON', () => {
    expect(parseFocusOrderReport(JSON.stringify({ schema: 'nope', pages: [] }))).toBeNull();
    expect(parseFocusOrderReport('{not json')).toBeNull();
  });

  it('returns null for absent text', () => {
    expect(parseFocusOrderReport(null)).toBeNull();
    expect(parseFocusOrderReport('')).toBeNull();
    expect(parseFocusOrderReport(undefined)).toBeNull();
  });

  it('drops a page whose facts are not an object or lack a boolean `settled`', () => {
    const raw = JSON.stringify({
      schema: FOCUS_ORDER_REPORT_SCHEMA,
      pages: [
        { routeName: '/a', criterion: '2.4.3', facts: 5 }, // facts not an object
        { routeName: '/b', criterion: '2.4.3', facts: { routeLabel: '/b', targets: [] } }, // settled missing
        { routeName: '/good', criterion: '2.4.3', facts: facts() },
      ],
    });
    expect(parseFocusOrderReport(raw)?.pages.map(p => p.routeName)).toEqual(['/good']);
  });

  it('drops a page with malformed facts but keeps valid ones', () => {
    const raw = JSON.stringify({
      schema: FOCUS_ORDER_REPORT_SCHEMA,
      engine: 'puppeteer',
      engineVersion: '25.18.1',
      pages: [
        { routeName: '/bad', criterion: '2.4.3', facts: { settled: 'yes' } }, // malformed
        { routeName: '/good', criterion: '2.4.3', facts: facts() },
      ],
    });
    expect(parseFocusOrderReport(raw)?.pages.map(p => p.routeName)).toEqual(['/good']);
  });

  it('rejects a focus-order target of the wrong shape', () => {
    const raw = JSON.stringify({
      schema: FOCUS_ORDER_REPORT_SCHEMA,
      pages: [
        { routeName: '/x', criterion: '2.4.3', facts: { ...facts(), targets: [{ sigHash: 'a', x: 'nope', y: 0, width: 1, height: 1 }] } },
      ],
    });
    expect(parseFocusOrderReport(raw)?.pages).toEqual([]);
  });

  it('drops a page entry that is not a well-formed object (missing routeName/criterion)', () => {
    const raw = JSON.stringify({
      schema: FOCUS_ORDER_REPORT_SCHEMA,
      pages: [
        null,
        { criterion: '2.4.3', facts: facts() }, // no routeName
        { routeName: '/x', facts: facts() }, // no criterion
        { routeName: '/good', criterion: '2.4.3', facts: facts() },
      ],
    });
    expect(parseFocusOrderReport(raw)?.pages.map(p => p.routeName)).toEqual(['/good']);
  });

  it('coerces a non-array `pages` and non-string engine fields to empty/null', () => {
    const parsed = parseFocusOrderReport(
      JSON.stringify({ schema: FOCUS_ORDER_REPORT_SCHEMA, engine: 42, engineVersion: {}, pages: 'nope' }),
    );
    expect(parsed).toMatchObject({ engine: null, engineVersion: null, pages: [] });
  });
});

describe('focusOrderDerive — assertedBy provenance', () => {
  it('falls back to the bare producer id when engine/version are absent', () => {
    const drafts = focusOrderDerive(
      { schema: FOCUS_ORDER_REPORT_SCHEMA, engine: null, engineVersion: null, pages: [
        { routeName: '/app', criterion: '2.4.3', facts: facts() },
      ] },
      REPO,
      AT,
    );
    expect(drafts[0].body.assertedBy).toBe('focus-order-sensor');
  });
});
