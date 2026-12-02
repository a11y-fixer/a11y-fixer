import { describe, it, expect } from 'vitest';
import type { A11yViolation } from '../../detector/index.js';
import { PdfRemediatorRegistry, type PdfRemediator } from './remediator.js';
import { PdfEditSession } from './edit-session.js';
import { PdfTitleRemediator } from './set-title.js';
import { buildPdf } from '../test-fixtures.js';
import { PDF_RULE } from '../ua-wcag-map.js';

const v = (id: string, wcagId: string): A11yViolation => ({
  id,
  wcagId,
  impact: 'serious',
  description: 'x',
  helpUrl: '',
  nodes: [{ html: '', target: ['document'], failureSummary: 'summary', pdfRef: {} }],
});

async function session() {
  return PdfEditSession.load(await buildPdf({ marked: true }));
}

describe('PdfRemediatorRegistry.applyAll', () => {
  it('human-flags a violation with no matching remediator', async () => {
    const reg = new PdfRemediatorRegistry();
    const [res] = await reg.applyAll([v('pdf-link-name', '2.4.4')], await session());
    expect(res.applied).toBe(false);
    expect(res.bucket).toBe('human-flagged');
    expect(res.description).toMatch(/No PDF remediator/);
  });

  it('catches a throwing remediator and records a human-flag', async () => {
    const reg = new PdfRemediatorRegistry();
    const boom: PdfRemediator = {
      wcagId: '2.4.4',
      canFix: () => true,
      fix: () => {
        throw new Error('kaboom');
      },
    };
    reg.register(boom);
    const [res] = await reg.applyAll([v('pdf-link-name', '2.4.4')], await session());
    expect(res.applied).toBe(false);
    expect(res.description).toMatch(/kaboom/);
  });

  it('first matching remediator wins (registration order)', async () => {
    const reg = new PdfRemediatorRegistry();
    reg.register(new PdfTitleRemediator());
    const match = reg.getRemediator(v(PDF_RULE.DOCUMENT_TITLE, '2.4.2'), await session());
    expect(match).toBeInstanceOf(PdfTitleRemediator);
  });
});

describe('PdfTitleRemediator with no filename', () => {
  it('human-flags when there is no title and no source name to derive one', async () => {
    const s = await PdfEditSession.load(await buildPdf({ marked: true })); // no meta.sourceName
    const res = await new PdfTitleRemediator().fix(v(PDF_RULE.DOCUMENT_TITLE, '2.4.2'), s);
    expect(res.applied).toBe(false);
    expect(res.humanNote).toMatch(/no filename to derive/);
  });
});
