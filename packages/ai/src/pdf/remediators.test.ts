import { describe, it, expect } from 'vitest';
import { detectPdf, PdfEditSession, walkStructTree, stringValue } from '@a11y-fixer/core/pdf';
import { PdfFigureAltRemediator, PdfLinkNameRemediator } from './remediators.js';
import { buildTaggedPdf, stubProvider } from './test-fixtures.js';

async function setup(bytes: Uint8Array) {
  const violations = await detectPdf(bytes);
  const session = await PdfEditSession.load(bytes, { sourceName: 'report.pdf' });
  return { violations, session };
}

function altOf(session: PdfEditSession, path: string): string | undefined {
  const el = walkStructTree(session.document)!.find(e => e.path === path);
  return el ? stringValue(el.dict, 'Alt') : undefined;
}

describe('PdfFigureAltRemediator', () => {
  it('writes vetted alt text onto unnamed figures', async () => {
    const bytes = await buildTaggedPdf({ title: 'Report', figures: 2 });
    const { violations, session } = await setup(bytes);
    const v = violations.find(x => x.wcagId === '1.1.1')!;

    const res = await new PdfFigureAltRemediator(stubProvider()).fix(v, session);
    expect(res.applied).toBe(true);
    expect(res.bucket).toBe('ai-assisted');
    expect(res.description).toMatch(/2 of 2/);
    expect(altOf(session, '/Figure[0]')).toBe('A bar chart of quarterly revenue growth');
    expect(altOf(session, '/Figure[1]')).toBeDefined();
  });

  it('human-flags a low-signal proposal and writes nothing', async () => {
    const bytes = await buildTaggedPdf({ title: 'Report', figures: 1 });
    const { violations, session } = await setup(bytes);
    const v = violations.find(x => x.wcagId === '1.1.1')!;

    const provider = stubProvider({
      proposeAltText: async () => ({ altText: 'image', confidence: 0.99, rationale: 'x' }),
    });
    const res = await new PdfFigureAltRemediator(provider).fix(v, session);
    expect(res.applied).toBe(false);
    expect(res.bucket).toBe('human-flagged');
    expect(altOf(session, '/Figure[0]')).toBeUndefined();
  });

  it('human-flags when the provider cannot propose alt text', async () => {
    const bytes = await buildTaggedPdf({ title: 'Report', figures: 1 });
    const { violations, session } = await setup(bytes);
    const v = violations.find(x => x.wcagId === '1.1.1')!;

    const provider = stubProvider({ proposeAltText: undefined });
    const res = await new PdfFigureAltRemediator(provider).fix(v, session);
    expect(res.applied).toBe(false);
    expect(res.description).toMatch(/No AI provider/);
  });

  it('human-flags every figure when the provider is unavailable', async () => {
    const bytes = await buildTaggedPdf({ title: 'Report', figures: 1 });
    const { violations, session } = await setup(bytes);
    const v = violations.find(x => x.wcagId === '1.1.1')!;
    const res = await new PdfFigureAltRemediator(stubProvider({ available: () => false })).fix(v, session);
    expect(res.applied).toBe(false);
  });
});

describe('PdfLinkNameRemediator', () => {
  it('writes vetted accessible names onto unnamed links with a destination', async () => {
    const bytes = await buildTaggedPdf({ title: 'Report', links: [{ uri: 'https://example.com/q4-report.pdf' }] });
    const { violations, session } = await setup(bytes);
    const v = violations.find(x => x.wcagId === '2.4.4')!;

    const res = await new PdfLinkNameRemediator(stubProvider()).fix(v, session);
    expect(res.applied).toBe(true);
    expect(altOf(session, '/Link[0]')).toBe('Download the quarterly revenue report');
  });

  it('vetoes an href-only proposal (slug echo)', async () => {
    const bytes = await buildTaggedPdf({ links: [{ uri: 'https://example.com/pricing' }] });
    const { violations, session } = await setup(bytes);
    const v = violations.find(x => x.wcagId === '2.4.4')!;

    const provider = stubProvider({
      proposeLinkName: async () => ({ linkText: 'pricing', confidence: 0.95, rationale: 'x' }),
    });
    const res = await new PdfLinkNameRemediator(provider).fix(v, session);
    expect(res.applied).toBe(false);
    expect(altOf(session, '/Link[0]')).toBeUndefined();
  });
});
