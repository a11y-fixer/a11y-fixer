import { describe, it, expect } from 'vitest';
import type { FocusVisibleFacts } from '@a11y-fixer/core/sensor';
import {
  parseFocusVisibleReport,
  focusVisibleDerive,
  FOCUS_VISIBLE_REPORT_SCHEMA,
  type FocusVisibleReport,
} from './focus-visible-derive.js';
import { pageSubjectKey } from './claim.js';

const REPO = 42;
const AT = '2026-02-01T00:00:00Z';

function facts(partial: Partial<FocusVisibleFacts> = {}): FocusVisibleFacts {
  return {
    routeLabel: '/app',
    settled: true,
    targets: [{ sigHash: 'a', hasIndicator: true }],
    ...partial,
  };
}

function report(pages: FocusVisibleReport['pages']): FocusVisibleReport {
  return { schema: FOCUS_VISIBLE_REPORT_SCHEMA, engine: 'puppeteer', engineVersion: '25.18.1', pages };
}

describe('focusVisibleDerive — server-side judging', () => {
  it('emits a runtime pass (2.4.7 is runtime-pass-eligible) with a dom-trace blob', () => {
    const drafts = focusVisibleDerive(
      report([{ routeName: '/app', criterion: '2.4.7', facts: facts() }]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].body).toMatchObject({
      subjectKind: 'page',
      subjectKey: pageSubjectKey(REPO, '/app'),
      criterion: '2.4.7',
      method: 'runtime',
      state: 'pass',
      confidence: 1,
      level: 'AA',
      assertedBy: 'focus-visible-sensor@puppeteer/25.18.1',
      assertedAt: AT,
    });
    expect(drafts[0].evidence?.type).toBe('dom-trace');
  });

  it('emits a fail when any element has no visible focus indicator', () => {
    const f = facts({ targets: [{ sigHash: 'a', hasIndicator: true }, { sigHash: 'b', hasIndicator: false }] });
    const drafts = focusVisibleDerive(report([{ routeName: '/app', criterion: '2.4.7', facts: f }]), REPO, AT);
    expect(drafts[0].body.state).toBe('fail');
    expect(drafts[0].evidence?.type).toBe('dom-trace');
  });

  it('not-evaluated carries no evidence (empty page / unsettled)', () => {
    const drafts = focusVisibleDerive(
      report([{ routeName: '/app', criterion: '2.4.7', facts: facts({ targets: [] }) }]),
      REPO,
      AT,
    );
    expect(drafts[0].body.state).toBe('not-evaluated');
    expect(drafts[0].evidence).toBeNull();
  });

  it('re-judges from facts — a forged hasIndicator flips the verdict (A9, backend decides)', () => {
    const forged = facts({ targets: [{ sigHash: 'a', hasIndicator: false }] });
    const drafts = focusVisibleDerive(report([{ routeName: '/app', criterion: '2.4.7', facts: forged }]), REPO, AT);
    expect(drafts[0].body.state).toBe('fail');
  });

  it('ignores a page claiming a criterion the sensor is not pinned to', () => {
    expect(
      focusVisibleDerive(report([{ routeName: '/app', criterion: '4.1.3', facts: facts() }]), REPO, AT),
    ).toHaveLength(0);
  });

  it('first-wins dedup: two reports for the same page collapse to one claim', () => {
    const drafts = focusVisibleDerive(
      report([
        { routeName: '/app', criterion: '2.4.7', facts: facts() },
        { routeName: '/app', criterion: '2.4.7', facts: facts({ targets: [{ sigHash: 'x', hasIndicator: false }] }) },
      ]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
  });

  it('A5 determinism: identical facts twice → identical evidence blob', () => {
    const f = facts({ targets: [{ sigHash: 'c', hasIndicator: true }, { sigHash: 'a', hasIndicator: true }] });
    const one = focusVisibleDerive(report([{ routeName: '/app', criterion: '2.4.7', facts: f }]), REPO, AT);
    const two = focusVisibleDerive(report([{ routeName: '/app', criterion: '2.4.7', facts: f }]), REPO, AT);
    expect(JSON.stringify(one[0].evidence?.blob)).toBe(JSON.stringify(two[0].evidence?.blob));
  });
});

describe('parseFocusVisibleReport — A9 ingest validation', () => {
  it('rejects wrong schema and non-JSON', () => {
    expect(parseFocusVisibleReport(JSON.stringify({ schema: 'nope', pages: [] }))).toBeNull();
    expect(parseFocusVisibleReport('{not json')).toBeNull();
  });

  it('drops a page with malformed facts but keeps valid ones', () => {
    const raw = JSON.stringify({
      schema: FOCUS_VISIBLE_REPORT_SCHEMA,
      engine: 'puppeteer',
      engineVersion: '25.18.1',
      pages: [
        { routeName: '/bad', criterion: '2.4.7', facts: { settled: 'yes' } }, // malformed
        { routeName: '/good', criterion: '2.4.7', facts: facts() },
      ],
    });
    expect(parseFocusVisibleReport(raw)?.pages.map(p => p.routeName)).toEqual(['/good']);
  });

  it('rejects a focus target of the wrong shape', () => {
    const raw = JSON.stringify({
      schema: FOCUS_VISIBLE_REPORT_SCHEMA,
      pages: [{ routeName: '/x', criterion: '2.4.7', facts: { ...facts(), targets: [{ sigHash: 1 }] } }],
    });
    expect(parseFocusVisibleReport(raw)?.pages).toEqual([]);
  });
});
