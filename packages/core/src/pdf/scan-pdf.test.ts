import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scanPdf, remediatePdf } from './scan-pdf.js';
import { detectPdf } from './detect.js';
import { PDF_RULE } from './ua-wcag-map.js';
import { buildPdf } from './test-fixtures.js';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'pdf-a11y-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

async function write(name: string, bytes: Uint8Array): Promise<string> {
  const p = path.join(dir, name);
  await writeFile(p, bytes);
  return p;
}

describe('scanPdf', () => {
  it('reads a file and returns detected violations', async () => {
    const p = await write('t.pdf', await buildPdf({ marked: true, title: 'T', lang: 'en' }));
    // marked+titled+lang => clean
    expect(await scanPdf(p)).toEqual([]);
    const p2 = await write('bad.pdf', await buildPdf({ marked: true }));
    expect((await scanPdf(p2)).map(v => v.id)).toContain(PDF_RULE.DOCUMENT_TITLE);
  });
});

describe('remediatePdf', () => {
  it('sets a derived title and a supplied lang, and re-scans clean for them', async () => {
    const p = await write('annual-revenue-2024.pdf', await buildPdf({ marked: true }));
    const res = await remediatePdf(p, { lang: 'en', outputPath: path.join(dir, 'out.pdf') });

    expect(res.skippedReason).toBeUndefined();
    expect(res.outputPath).toBe(path.join(dir, 'out.pdf'));
    const applied = res.fixes.filter(f => f.applied);
    expect(applied.map(f => f.wcagId).sort()).toEqual(['2.4.2', '3.1.1']);
    // Title derived from the filename.
    expect(applied.find(f => f.wcagId === '2.4.2')?.after).toBe('annual revenue 2024');

    const out = await detectPdf(new Uint8Array(await readFile(res.outputPath!)));
    const outIds = out.map(v => v.id);
    expect(outIds).not.toContain(PDF_RULE.DOCUMENT_TITLE);
    expect(outIds).not.toContain(PDF_RULE.LANG);
  });

  it('human-flags lang when none is supplied', async () => {
    const p = await write('t.pdf', await buildPdf({ marked: true, title: 'T' }));
    const res = await remediatePdf(p);
    const lang = res.fixes.find(f => f.wcagId === '3.1.1');
    expect(lang?.applied).toBe(false);
    expect(lang?.bucket).toBe('human-flagged');
  });

  it('human-flags an untagged document (1.3.1) rather than fixing it', async () => {
    const p = await write('t.pdf', await buildPdf({ title: 'T', lang: 'en' }));
    const res = await remediatePdf(p, { lang: 'en' });
    const untagged = res.fixes.find(f => f.wcagId === '1.3.1');
    expect(untagged?.applied).toBe(false);
    expect(untagged?.bucket).toBe('human-flagged');
  });

  it('refuses to remediate a signed PDF', async () => {
    const p = await write('signed.pdf', await buildPdf({ signed: true }));
    const res = await remediatePdf(p, { lang: 'en' });
    expect(res.skippedReason).toBe('signed');
    expect(res.outputPath).toBeNull();
    expect(res.fixes).toEqual([]);
    expect(res.violations.length).toBeGreaterThan(0);
  });

  it('writes nothing when no fix applies', async () => {
    // Untagged + no filename-derivable issue it can fix, no lang supplied.
    const p = await write('x.pdf', await buildPdf({ title: 'T', lang: 'en' }));
    const res = await remediatePdf(p); // only untagged -> human-flag
    expect(res.outputPath).toBeNull();
  });

  it('rejects an invalid supplied lang', async () => {
    const p = await write('t.pdf', await buildPdf({ marked: true, title: 'T' }));
    const res = await remediatePdf(p, { lang: 'xx_yy_zz' });
    const lang = res.fixes.find(f => f.wcagId === '3.1.1');
    expect(lang?.applied).toBe(false);
    expect(lang?.humanNote).toMatch(/not a valid BCP-47/);
  });

  it('turns on DisplayDocTitle without overwriting an existing title', async () => {
    const p = await write('t.pdf', await buildPdf({ marked: true, lang: 'en', title: 'Real Title', displayTitle: false }));
    const res = await remediatePdf(p, { outputPath: path.join(dir, 'out.pdf') });
    const title = res.fixes.find(f => f.wcagId === '2.4.2');
    expect(title?.applied).toBe(true);
    expect(title?.after).toMatch(/DisplayDocTitle: true/);
    const out = await detectPdf(new Uint8Array(await readFile(res.outputPath!)));
    expect(out.map(v => v.id)).not.toContain(PDF_RULE.DOCUMENT_TITLE);
  });
});
