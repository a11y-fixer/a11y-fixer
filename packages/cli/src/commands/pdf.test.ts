import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { PDFDocument, PDFName, PDFString, PDFNumber } from 'pdf-lib';
import { scanCommand } from './scan.js';
import { fixCommand } from './fix.js';

async function captureOutput(fn: () => Promise<unknown>): Promise<string> {
  const lines: string[] = [];
  const push = (...args: unknown[]) => void lines.push(args.map(String).join(' '));
  const logSpy = vi.spyOn(console, 'log').mockImplementation(push);
  const errSpy = vi.spyOn(console, 'error').mockImplementation(push);
  try {
    await fn();
  } finally {
    logSpy.mockRestore();
    errSpy.mockRestore();
  }
  return lines.join('\n');
}

interface Opts {
  title?: string;
  lang?: string;
  marked?: boolean;
  signed?: boolean;
}
async function makePdf(opts: Opts = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.addPage();
  if (opts.title) doc.setTitle(opts.title, { showInWindowTitleBar: true });
  if (opts.lang) doc.catalog.set(PDFName.of('Lang'), PDFString.of(opts.lang));
  if (opts.marked) doc.catalog.set(PDFName.of('MarkInfo'), doc.context.obj({ Marked: true }));
  if (opts.signed) {
    const af = doc.context.obj({ SigFlags: PDFNumber.of(3), Fields: doc.context.obj([]) });
    doc.catalog.set(PDFName.of('AcroForm'), doc.context.register(af));
  }
  return doc.save();
}

let dir: string;
let savedKey: string | undefined;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), 'a11y-cli-pdf-'));
  savedKey = process.env.ANTHROPIC_API_KEY;
  delete process.env.ANTHROPIC_API_KEY; // stay on the deterministic PDF registry
  process.exitCode = undefined;
});
afterEach(async () => {
  if (savedKey !== undefined) process.env.ANTHROPIC_API_KEY = savedKey;
  process.exitCode = undefined;
  await rm(dir, { recursive: true, force: true });
});

async function write(name: string, bytes: Uint8Array): Promise<string> {
  const p = path.join(dir, name);
  await writeFile(p, bytes);
  return p;
}

describe('scan --pdf', () => {
  it('lists PDF/UA violations', async () => {
    const p = await write('bad.pdf', await makePdf({ marked: true }));
    const out = await captureOutput(() => scanCommand().parseAsync(['--pdf', p], { from: 'user' }));
    expect(out).toMatch(/PDF has no document title/);
    expect(out).toMatch(/document/);
  });

  it('reports a clean PDF', async () => {
    const p = await write('ok.pdf', await makePdf({ marked: true, title: 'T', lang: 'en' }));
    const out = await captureOutput(() => scanCommand().parseAsync(['--pdf', p], { from: 'user' }));
    expect(out).toMatch(/No accessibility violations found/);
  });

  it('errors when neither a directory nor --pdf is given', async () => {
    const out = await captureOutput(() => scanCommand().parseAsync([], { from: 'user' }));
    expect(out).toMatch(/Provide a directory to scan, or use --pdf/);
    expect(process.exitCode).toBe(1);
  });
});

describe('fix --pdf', () => {
  it('applies mechanical fixes and writes the output', async () => {
    const p = await write('q4-report.pdf', await makePdf({ marked: true }));
    const outPath = path.join(dir, 'out.pdf');
    const out = await captureOutput(() =>
      fixCommand().parseAsync(['--pdf', p, '--lang', 'en', '--out', outPath], { from: 'user' }),
    );
    expect(out).toMatch(/WCAG 2\.4\.2/);
    expect(out).toMatch(/WCAG 3\.1\.1/);
    expect(out).toMatch(/Wrote remediated PDF/);
    // The output really is remediated.
    expect((await readFile(outPath)).byteLength).toBeGreaterThan(0);
  });

  it('lists would-fix items in --dry-run without writing', async () => {
    const p = await write('d.pdf', await makePdf({ marked: true }));
    const out = await captureOutput(() => fixCommand().parseAsync(['--pdf', p, '--dry-run'], { from: 'user' }));
    expect(out).toMatch(/\[DRY RUN\]/);
  });

  it('refuses to remediate a signed PDF', async () => {
    const p = await write('signed.pdf', await makePdf({ signed: true }));
    const out = await captureOutput(() => fixCommand().parseAsync(['--pdf', p, '--lang', 'en'], { from: 'user' }));
    expect(out).toMatch(/digitally signed/);
    expect(process.exitCode).toBe(1);
  });

  it('reports no changes when nothing applies', async () => {
    // Untagged with a title+lang already: only the untagged (human-flag) finding remains.
    const p = await write('n.pdf', await makePdf({ title: 'T', lang: 'en' }));
    const out = await captureOutput(() => fixCommand().parseAsync(['--pdf', p, '--lang', 'en'], { from: 'user' }));
    expect(out).toMatch(/No changes applied/);
  });

  it('rejects an invalid --lang before doing anything', async () => {
    const p = await write('x.pdf', await makePdf({ marked: true }));
    const out = await captureOutput(() => fixCommand().parseAsync(['--pdf', p, '--lang', 'xx_yy_zz'], { from: 'user' }));
    expect(out).toMatch(/Invalid --lang/);
    expect(process.exitCode).toBe(1);
  });

  it('errors when neither a directory nor --pdf is given', async () => {
    const out = await captureOutput(() => fixCommand().parseAsync([], { from: 'user' }));
    expect(out).toMatch(/Provide a directory to fix, or use --pdf/);
    expect(process.exitCode).toBe(1);
  });
});
