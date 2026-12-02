import { describe, it, expect } from 'vitest';
import { derivePdfClaims, toSemanticReport, type PdfDerivableScan } from './pdf-derive.js';
import { pageSubjectKey, componentSubjectKey } from './claim.js';
import type { AltTextProposal } from '@a11y-fixer/core/semantic';

const BASE = {
  repoId: 7,
  path: 'docs/report.pdf',
  assertedAt: '2026-01-01T00:00:00Z',
};

function claimFor(drafts: ReturnType<typeof derivePdfClaims>, subjectKey: string, criterion: string) {
  return drafts.find(d => d.body.subjectKey === subjectKey && d.body.criterion === criterion);
}

describe('derivePdfClaims — document level', () => {
  it('emits a deterministic fail for each failed document criterion and pass otherwise', async () => {
    const scan: PdfDerivableScan = {
      ...BASE,
      tagged: false,
      findings: [
        { ruleId: 'pdf-untagged', wcagId: '1.3.1', impact: 'critical', locator: null },
        { ruleId: 'pdf-lang', wcagId: '3.1.1', impact: 'serious', locator: null },
      ],
    };
    const drafts = derivePdfClaims(scan);
    const page = pageSubjectKey(7, 'docs/report.pdf');

    expect(claimFor(drafts, page, '1.3.1')?.body.state).toBe('fail');
    expect(claimFor(drafts, page, '3.1.1')?.body.state).toBe('fail');
    // 2.4.2 had no finding → pass.
    expect(claimFor(drafts, page, '2.4.2')?.body.state).toBe('pass');
    // All document claims are deterministic / full confidence.
    for (const c of ['1.3.1', '2.4.2', '3.1.1']) {
      const d = claimFor(drafts, page, c)!;
      expect(d.body.method).toBe('deterministic');
      expect(d.body.confidence).toBe(1);
      expect(d.body.subjectKind).toBe('page');
    }
  });
});

describe('derivePdfClaims — component level', () => {
  const survivingAlt: AltTextProposal = {
    path: 'docs/report.pdf',
    locator: '/Figure[0]',
    altText: 'A bar chart of quarterly revenue growth',
    confidence: 0.9,
    rationale: 'from context',
    context: 'Document title: Report\nPDF structure element: /Figure[0]',
    filename: 'report.pdf',
    diff: null,
  };

  it('emits a semantic pass for a surviving proposal and a fail for an unremediated figure', () => {
    const scan: PdfDerivableScan = {
      ...BASE,
      tagged: true,
      findings: [
        { ruleId: 'pdf-figure-alt', wcagId: '1.1.1', impact: 'serious', locator: '/Figure[0]' },
        { ruleId: 'pdf-figure-alt', wcagId: '1.1.1', impact: 'serious', locator: '/Figure[1]' },
      ],
      proposals: [survivingAlt], // only /Figure[0] earns a name
    };
    const drafts = derivePdfClaims(scan);

    const fig0 = componentSubjectKey(7, 'docs/report.pdf', '/Figure[0]');
    const fig1 = componentSubjectKey(7, 'docs/report.pdf', '/Figure[1]');

    const pass = claimFor(drafts, fig0, '1.1.1')!;
    expect(pass.body.state).toBe('pass');
    expect(pass.body.method).toBe('semantic');
    expect(pass.body.confidence).toBeLessThan(1);
    expect(pass.body.subjectKind).toBe('component');

    const fail = claimFor(drafts, fig1, '1.1.1')!;
    expect(fail.body.state).toBe('fail');
    expect(fail.body.method).toBe('deterministic');

    // No duplicate claim for the remediated figure.
    expect(drafts.filter(d => d.body.subjectKey === fig0 && d.body.criterion === '1.1.1')).toHaveLength(1);
  });

  it('a vetoed proposal leaves the figure as a deterministic fail', () => {
    const vetoed: AltTextProposal = { ...survivingAlt, altText: 'image', context: '' }; // empty-context veto
    const scan: PdfDerivableScan = {
      ...BASE,
      tagged: true,
      findings: [{ ruleId: 'pdf-figure-alt', wcagId: '1.1.1', impact: 'serious', locator: '/Figure[0]' }],
      proposals: [vetoed],
    };
    const drafts = derivePdfClaims(scan);
    const fig0 = componentSubjectKey(7, 'docs/report.pdf', '/Figure[0]');
    expect(claimFor(drafts, fig0, '1.1.1')?.body.state).toBe('fail');
  });
});

describe('toSemanticReport', () => {
  it('wraps proposals in the shared schema envelope', () => {
    const report = toSemanticReport([]);
    expect(report.schema).toBe('a11y-fixer.semantic/1');
    expect(report.agent).toBe('pdf-semantic-agent');
  });
});
