import { describe, it, expect } from 'vitest';
import type { NonTextContrastFacts } from '@a11y-fixer/core/sensor';
import {
  parseNonTextContrastReport,
  nonTextContrastDerive,
  NON_TEXT_CONTRAST_REPORT_SCHEMA,
  type NonTextContrastReport,
} from './non-text-contrast-derive.js';
import { pageSubjectKey } from './claim.js';

const REPO = 42;
const AT = '2026-02-01T00:00:00Z';

function facts(partial: Partial<NonTextContrastFacts> = {}): NonTextContrastFacts {
  return {
    routeLabel: '/app',
    settled: true,
    targets: [{ sigHash: 'a', kind: 'control', ratio: 4.5, meets: true }],
    ...partial,
  };
}

function report(pages: NonTextContrastReport['pages']): NonTextContrastReport {
  return { schema: NON_TEXT_CONTRAST_REPORT_SCHEMA, engine: 'puppeteer', engineVersion: '25.18.1', pages };
}

describe('nonTextContrastDerive — server-side judging', () => {
  it('demotes a clean page to not-evaluated (1.4.11 is NOT runtime-pass-eligible)', () => {
    const drafts = nonTextContrastDerive(
      report([{ routeName: '/app', criterion: '1.4.11', facts: facts() }]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].body).toMatchObject({
      subjectKind: 'page',
      subjectKey: pageSubjectKey(REPO, '/app'),
      criterion: '1.4.11',
      method: 'runtime',
      state: 'not-evaluated',
      level: 'AA',
      assertedBy: 'non-text-contrast-sensor@puppeteer/25.18.1',
      assertedAt: AT,
    });
    expect(drafts[0].evidence).toBeNull(); // not-evaluated carries no evidence
  });

  it('emits a signed fail with a dom-trace blob when an element is below 3:1', () => {
    const f = facts({ targets: [{ sigHash: 'a', kind: 'control', ratio: 2, meets: false }] });
    const drafts = nonTextContrastDerive(report([{ routeName: '/app', criterion: '1.4.11', facts: f }]), REPO, AT);
    expect(drafts[0].body.state).toBe('fail');
    expect(drafts[0].body.confidence).toBe(1);
    expect(drafts[0].evidence?.type).toBe('dom-trace');
  });

  it('re-judges from facts — a forged `meets` flips the verdict (A9, backend decides)', () => {
    const forged = facts({ targets: [{ sigHash: 'a', kind: 'control', ratio: 2, meets: false }] });
    const drafts = nonTextContrastDerive(report([{ routeName: '/app', criterion: '1.4.11', facts: forged }]), REPO, AT);
    expect(drafts[0].body.state).toBe('fail');
  });

  it('ignores a page claiming a criterion the sensor is not pinned to', () => {
    expect(
      nonTextContrastDerive(report([{ routeName: '/app', criterion: '2.4.7', facts: facts() }]), REPO, AT),
    ).toHaveLength(0);
  });

  it('first-wins dedup: two reports for the same page collapse to one claim', () => {
    const drafts = nonTextContrastDerive(
      report([
        { routeName: '/app', criterion: '1.4.11', facts: facts() },
        { routeName: '/app', criterion: '1.4.11', facts: facts({ targets: [{ sigHash: 'x', kind: 'control', ratio: 2, meets: false }] }) },
      ]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
  });

  it('A5 determinism: identical facts twice → identical evidence blob', () => {
    const f = facts({
      targets: [
        { sigHash: 'c', kind: 'control', ratio: 2, meets: false },
        { sigHash: 'a', kind: 'graphical', ratio: 2, meets: false },
      ],
    });
    const one = nonTextContrastDerive(report([{ routeName: '/app', criterion: '1.4.11', facts: f }]), REPO, AT);
    const two = nonTextContrastDerive(report([{ routeName: '/app', criterion: '1.4.11', facts: f }]), REPO, AT);
    expect(JSON.stringify(one[0].evidence?.blob)).toBe(JSON.stringify(two[0].evidence?.blob));
  });
});

describe('parseNonTextContrastReport — A9 ingest validation', () => {
  it('rejects wrong schema and non-JSON', () => {
    expect(parseNonTextContrastReport(JSON.stringify({ schema: 'nope', pages: [] }))).toBeNull();
    expect(parseNonTextContrastReport('{not json')).toBeNull();
  });

  it('drops a page with malformed facts but keeps valid ones', () => {
    const raw = JSON.stringify({
      schema: NON_TEXT_CONTRAST_REPORT_SCHEMA,
      engine: 'puppeteer',
      engineVersion: '25.18.1',
      pages: [
        { routeName: '/bad', criterion: '1.4.11', facts: { settled: 'yes' } }, // malformed
        { routeName: '/good', criterion: '1.4.11', facts: facts() },
      ],
    });
    expect(parseNonTextContrastReport(raw)?.pages.map(p => p.routeName)).toEqual(['/good']);
  });

  it('rejects a target of the wrong shape', () => {
    const raw = JSON.stringify({
      schema: NON_TEXT_CONTRAST_REPORT_SCHEMA,
      pages: [{ routeName: '/x', criterion: '1.4.11', facts: { ...facts(), targets: [{ sigHash: 'a', kind: 'nope', ratio: 3, meets: true }] } }],
    });
    expect(parseNonTextContrastReport(raw)?.pages).toEqual([]);
  });
});
