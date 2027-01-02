import { describe, it, expect } from 'vitest';
import type { HoverFocusFacts } from '@a11y-fixer/core/sensor';
import {
  parseHoverFocusReport,
  hoverFocusDerive,
  HOVER_FOCUS_REPORT_SCHEMA,
  type HoverFocusReport,
} from './hover-focus-derive.js';
import { pageSubjectKey } from './claim.js';
import { levelOf } from './wcag-matrix.js';

const REPO = 42;
const AT = '2026-02-01T00:00:00Z';

function facts(partial: Partial<HoverFocusFacts> = {}): HoverFocusFacts {
  return {
    routeLabel: '/help',
    settled: true,
    targets: [{ sigHash: 'a', via: 'hover', dismissable: true, hoverable: true, persistent: true }],
    ...partial,
  };
}

function report(pages: HoverFocusReport['pages']): HoverFocusReport {
  return { schema: HOVER_FOCUS_REPORT_SCHEMA, engine: 'puppeteer', engineVersion: '25.18.1', pages };
}

describe('wcag-matrix carries 1.4.13 at AA', () => {
  it('levelOf resolves (else the derive would silently drop the claim)', () => {
    expect(levelOf('1.4.13')).toBe('AA');
  });
});

describe('hoverFocusDerive — server-side judging', () => {
  it('mints a signed pass (1.4.13 is runtime-pass-eligible) with confidence 1 and a dom-trace blob', () => {
    const drafts = hoverFocusDerive(
      report([{ routeName: '/help', criterion: '1.4.13', facts: facts() }]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
    expect(drafts[0].body).toMatchObject({
      subjectKind: 'page',
      subjectKey: pageSubjectKey(REPO, '/help'),
      criterion: '1.4.13',
      method: 'runtime',
      state: 'pass',
      level: 'AA',
      confidence: 1,
      assertedBy: 'hover-focus-sensor@puppeteer/25.18.1',
      assertedAt: AT,
    });
    expect(drafts[0].evidence?.type).toBe('dom-trace');
  });

  it('emits a signed fail when a revealed target is not dismissable', () => {
    const f = facts({
      targets: [{ sigHash: 'a', via: 'hover', dismissable: false, hoverable: true, persistent: true }],
    });
    const drafts = hoverFocusDerive(report([{ routeName: '/help', criterion: '1.4.13', facts: f }]), REPO, AT);
    expect(drafts[0].body.state).toBe('fail');
    expect(drafts[0].body.confidence).toBe(1);
    expect(drafts[0].evidence?.type).toBe('dom-trace');
  });

  it('re-judges from facts — a forged mix still fails the page (A9)', () => {
    const forged = facts({
      targets: [
        { sigHash: 'a', via: 'hover', dismissable: true, hoverable: true, persistent: true },
        { sigHash: 'b', via: 'focus', dismissable: true, hoverable: false, persistent: true },
      ],
    });
    const drafts = hoverFocusDerive(report([{ routeName: '/help', criterion: '1.4.13', facts: forged }]), REPO, AT);
    expect(drafts[0].body.state).toBe('fail');
  });

  it('a page where no trigger revealed content is not-evaluated (null evidence)', () => {
    const f = facts({ targets: [] });
    const drafts = hoverFocusDerive(report([{ routeName: '/help', criterion: '1.4.13', facts: f }]), REPO, AT);
    expect(drafts[0].body.state).toBe('not-evaluated');
    expect(drafts[0].evidence).toBeNull();
  });

  it('ignores a page claiming a criterion the sensor is not pinned to', () => {
    expect(
      hoverFocusDerive(report([{ routeName: '/help', criterion: '1.4.11', facts: facts() }]), REPO, AT),
    ).toHaveLength(0);
  });

  it('first-wins dedup: two reports for the same page collapse to one claim', () => {
    const drafts = hoverFocusDerive(
      report([
        { routeName: '/help', criterion: '1.4.13', facts: facts() },
        {
          routeName: '/help',
          criterion: '1.4.13',
          facts: facts({ targets: [{ sigHash: 'x', via: 'hover', dismissable: false, hoverable: true, persistent: true }] }),
        },
      ]),
      REPO,
      AT,
    );
    expect(drafts).toHaveLength(1);
  });

  it('A5 determinism: identical facts twice → identical evidence blob', () => {
    const f = facts({
      targets: [
        { sigHash: 'z', via: 'focus', dismissable: false, hoverable: true, persistent: true },
        { sigHash: 'a', via: 'hover', dismissable: true, hoverable: true, persistent: false },
      ],
    });
    const one = hoverFocusDerive(report([{ routeName: '/help', criterion: '1.4.13', facts: f }]), REPO, AT);
    const two = hoverFocusDerive(report([{ routeName: '/help', criterion: '1.4.13', facts: f }]), REPO, AT);
    expect(JSON.stringify(one[0].evidence?.blob)).toBe(JSON.stringify(two[0].evidence?.blob));
  });
});

describe('parseHoverFocusReport — A9 ingest validation', () => {
  it('rejects wrong schema and non-JSON', () => {
    expect(parseHoverFocusReport(JSON.stringify({ schema: 'nope', pages: [] }))).toBeNull();
    expect(parseHoverFocusReport('{not json')).toBeNull();
  });

  it('drops a page with malformed facts but keeps valid ones', () => {
    const raw = JSON.stringify({
      schema: HOVER_FOCUS_REPORT_SCHEMA,
      engine: 'puppeteer',
      engineVersion: '25.18.1',
      pages: [
        { routeName: '/bad', criterion: '1.4.13', facts: { settled: 'yes' } }, // malformed
        { routeName: '/good', criterion: '1.4.13', facts: facts() },
      ],
    });
    expect(parseHoverFocusReport(raw)?.pages.map(p => p.routeName)).toEqual(['/good']);
  });

  it('rejects a target of the wrong shape (bad `via`, non-boolean props)', () => {
    const raw = JSON.stringify({
      schema: HOVER_FOCUS_REPORT_SCHEMA,
      pages: [
        {
          routeName: '/x',
          criterion: '1.4.13',
          facts: { ...facts(), targets: [{ sigHash: 'a', via: 'tap', dismissable: 'yes', hoverable: true, persistent: true }] },
        },
      ],
    });
    expect(parseHoverFocusReport(raw)?.pages).toEqual([]);
  });
});
