import { describe, it, expect } from 'vitest';
import type { ErrorIdentificationFacts } from '@a11y-fixer/core/sensor';
import {
  parseErrorIdentificationReport,
  errorIdentificationDerive,
  ERROR_IDENTIFICATION_REPORT_SCHEMA,
  type ErrorIdentificationReport,
} from './error-identification-derive.js';
import { pageSubjectKey } from './claim.js';

const REPO = 42;
const AT = '2026-02-01T00:00:00Z';

function facts(partial: Partial<ErrorIdentificationFacts> = {}): ErrorIdentificationFacts {
  return {
    routeLabel: '/signup',
    settled: true,
    forms: [{ formSigHash: 'a', errorDetected: true, identifiedInText: true, erroringFieldSigHashes: ['f1'] }],
    ...partial,
  };
}

function report(pages: ErrorIdentificationReport['pages']): ErrorIdentificationReport {
  return { schema: ERROR_IDENTIFICATION_REPORT_SCHEMA, engine: 'puppeteer', engineVersion: '25.18.1', pages };
}

describe('errorIdentificationDerive — server-side judging', () => {
  it('demotes an all-identified page to not-evaluated (3.3.1 is NOT runtime-pass-eligible)', () => {
    const drafts = errorIdentificationDerive(
      report([{ routeName: '/signup', criterion: '3.3.1', facts: facts() }]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].body).toMatchObject({
      subjectKind: 'page',
      subjectKey: pageSubjectKey(REPO, '/signup'),
      criterion: '3.3.1',
      method: 'runtime',
      state: 'not-evaluated',
      level: 'A',
      assertedBy: 'error-identification-sensor@puppeteer/25.18.1',
      assertedAt: AT,
    });
    expect(drafts[0].evidence).toBeNull(); // not-evaluated carries no evidence
  });

  it('emits a signed fail with a dom-trace blob when a detected error is not identified', () => {
    const f = facts({
      forms: [{ formSigHash: 'a', errorDetected: true, identifiedInText: false, erroringFieldSigHashes: ['f1'] }],
    });
    const drafts = errorIdentificationDerive(report([{ routeName: '/signup', criterion: '3.3.1', facts: f }]), REPO, AT);
    expect(drafts[0].body.state).toBe('fail');
    expect(drafts[0].body.confidence).toBe(1);
    expect(drafts[0].evidence?.type).toBe('dom-trace');
  });

  it('re-judges from facts — a forged `identifiedInText` cannot mint a pass (A9)', () => {
    // Even if a form claims it was identified, a sibling unidentified form fails
    // the page; the backend re-judges rather than trusting any per-form claim.
    const forged = facts({
      forms: [
        { formSigHash: 'a', errorDetected: true, identifiedInText: true, erroringFieldSigHashes: ['f1'] },
        { formSigHash: 'b', errorDetected: true, identifiedInText: false, erroringFieldSigHashes: ['f2'] },
      ],
    });
    const drafts = errorIdentificationDerive(report([{ routeName: '/signup', criterion: '3.3.1', facts: forged }]), REPO, AT);
    expect(drafts[0].body.state).toBe('fail');
  });

  it('a page where no form detected an error is not-evaluated', () => {
    const f = facts({ forms: [] });
    const drafts = errorIdentificationDerive(report([{ routeName: '/signup', criterion: '3.3.1', facts: f }]), REPO, AT);
    expect(drafts[0].body.state).toBe('not-evaluated');
  });

  it('ignores a page claiming a criterion the sensor is not pinned to', () => {
    expect(
      errorIdentificationDerive(report([{ routeName: '/signup', criterion: '3.3.3', facts: facts() }]), REPO, AT),
    ).toHaveLength(0);
  });

  it('first-wins dedup: two reports for the same page collapse to one claim', () => {
    const drafts = errorIdentificationDerive(
      report([
        { routeName: '/signup', criterion: '3.3.1', facts: facts() },
        {
          routeName: '/signup',
          criterion: '3.3.1',
          facts: facts({ forms: [{ formSigHash: 'x', errorDetected: true, identifiedInText: false, erroringFieldSigHashes: [] }] }),
        },
      ]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
  });

  it('A5 determinism: identical facts twice → identical evidence blob', () => {
    const f = facts({
      forms: [
        { formSigHash: 'c', errorDetected: true, identifiedInText: false, erroringFieldSigHashes: ['z', 'a'] },
        { formSigHash: 'a', errorDetected: true, identifiedInText: false, erroringFieldSigHashes: ['m'] },
      ],
    });
    const one = errorIdentificationDerive(report([{ routeName: '/signup', criterion: '3.3.1', facts: f }]), REPO, AT);
    const two = errorIdentificationDerive(report([{ routeName: '/signup', criterion: '3.3.1', facts: f }]), REPO, AT);
    expect(JSON.stringify(one[0].evidence?.blob)).toBe(JSON.stringify(two[0].evidence?.blob));
  });
});

describe('parseErrorIdentificationReport — A9 ingest validation', () => {
  it('rejects wrong schema and non-JSON', () => {
    expect(parseErrorIdentificationReport(JSON.stringify({ schema: 'nope', pages: [] }))).toBeNull();
    expect(parseErrorIdentificationReport('{not json')).toBeNull();
  });

  it('drops a page with malformed facts but keeps valid ones', () => {
    const raw = JSON.stringify({
      schema: ERROR_IDENTIFICATION_REPORT_SCHEMA,
      engine: 'puppeteer',
      engineVersion: '25.18.1',
      pages: [
        { routeName: '/bad', criterion: '3.3.1', facts: { settled: 'yes' } }, // malformed
        { routeName: '/good', criterion: '3.3.1', facts: facts() },
      ],
    });
    expect(parseErrorIdentificationReport(raw)?.pages.map(p => p.routeName)).toEqual(['/good']);
  });

  it('rejects a form of the wrong shape', () => {
    const raw = JSON.stringify({
      schema: ERROR_IDENTIFICATION_REPORT_SCHEMA,
      pages: [
        {
          routeName: '/x',
          criterion: '3.3.1',
          facts: { ...facts(), forms: [{ formSigHash: 'a', errorDetected: 'yes', identifiedInText: true, erroringFieldSigHashes: [] }] },
        },
      ],
    });
    expect(parseErrorIdentificationReport(raw)?.pages).toEqual([]);
  });
});
