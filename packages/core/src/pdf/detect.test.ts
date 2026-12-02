import { describe, it, expect } from 'vitest';
import { detectPdf } from './detect.js';
import { PDF_RULE } from './ua-wcag-map.js';
import { buildPdf, buildGoodPdf } from './test-fixtures.js';

const ids = (vs: { id: string }[]) => vs.map(v => v.id);

describe('detectPdf', () => {
  it('reports nothing for a conformant PDF', async () => {
    const vs = await detectPdf(await buildGoodPdf());
    expect(vs).toEqual([]);
  });

  it('flags an untagged PDF as 1.3.1 (critical)', async () => {
    const vs = await detectPdf(await buildPdf({ title: 'T', lang: 'en', marked: false }));
    const untagged = vs.find(v => v.id === PDF_RULE.UNTAGGED);
    expect(untagged).toBeDefined();
    expect(untagged?.wcagId).toBe('1.3.1');
    expect(untagged?.impact).toBe('critical');
  });

  it('flags a missing document title as 2.4.2', async () => {
    const vs = await detectPdf(await buildPdf({ lang: 'en', marked: true }));
    const title = vs.find(v => v.id === PDF_RULE.DOCUMENT_TITLE);
    expect(title?.wcagId).toBe('2.4.2');
    expect(title?.impact).toBe('serious');
  });

  it('flags a present-but-undisplayed title as 2.4.2 (moderate)', async () => {
    const vs = await detectPdf(
      await buildPdf({ title: 'Has Title', displayTitle: false, lang: 'en', marked: true }),
    );
    const title = vs.find(v => v.id === PDF_RULE.DOCUMENT_TITLE);
    expect(title?.impact).toBe('moderate');
    expect(title?.nodes[0].failureSummary).toMatch(/DisplayDocTitle/);
  });

  it('flags a missing language as 3.1.1', async () => {
    const vs = await detectPdf(await buildPdf({ title: 'T', marked: true }));
    expect(ids(vs)).toContain(PDF_RULE.LANG);
    expect(vs.find(v => v.id === PDF_RULE.LANG)?.wcagId).toBe('3.1.1');
  });

  it('treats an empty /Lang as missing', async () => {
    const vs = await detectPdf(await buildPdf({ title: 'T', lang: '   ', marked: true }));
    expect(ids(vs)).toContain(PDF_RULE.LANG);
  });

  it('flags figures without alt text, one node each, and skips those with alt', async () => {
    const vs = await detectPdf(
      await buildPdf({
        title: 'T',
        lang: 'en',
        marked: true,
        figures: [{ alt: 'described' }, {}, {}],
      }),
    );
    const fig = vs.find(v => v.id === PDF_RULE.FIGURE_ALT);
    expect(fig?.wcagId).toBe('1.1.1');
    expect(fig?.nodes).toHaveLength(2);
    expect(fig?.nodes[0].pdfRef?.structPath).toMatch(/\/Figure\[\d+\]/);
  });

  it('flags links without an accessible name', async () => {
    const vs = await detectPdf(
      await buildPdf({ title: 'T', lang: 'en', marked: true, links: [{}, { alt: 'named' }] }),
    );
    const link = vs.find(v => v.id === PDF_RULE.LINK_NAME);
    expect(link?.wcagId).toBe('2.4.4');
    expect(link?.nodes).toHaveLength(1);
  });

  it('does not walk the structure tree of an untagged PDF', async () => {
    // Figures present but the doc is not marked: only the untagged finding fires.
    const vs = await detectPdf(await buildPdf({ title: 'T', lang: 'en', figures: [{}] }));
    expect(ids(vs)).toContain(PDF_RULE.UNTAGGED);
    expect(ids(vs)).not.toContain(PDF_RULE.FIGURE_ALT);
  });
});
