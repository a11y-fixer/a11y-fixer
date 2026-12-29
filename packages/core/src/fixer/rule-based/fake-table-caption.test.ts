import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FakeTableCaptionFixer } from './fake-table-caption.js';
import { scanFakeTableCaptions, FAKE_TABLE_CAPTION_RULE } from '../../scanner/fake-table-caption.js';
import { buildCoreRegistry } from '../defaults.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(file?: string, line?: number, id = FAKE_TABLE_CAPTION_RULE): A11yViolation {
  return {
    id,
    wcagId: '1.3.1',
    impact: 'moderate',
    description: 'fake caption',
    helpUrl: '',
    nodes: [{ html: '<table>', target: ['table'], failureSummary: '', sourceFile: file, sourceLine: line, sourceColumn: 1 }],
  };
}

const BOLD_FIRST_ROW = `<table>
  <tr><td colspan="2"><strong>Quarterly results</strong></td></tr>
  <tr><th>Quarter</th><th>Revenue</th></tr>
  <tr><td>Q1</td><td>$10</td></tr>
</table>`;

const ADJACENT_TEXT = `<p><strong>Monthly totals</strong></p>
<table>
  <tr><th>Month</th><th>Total</th></tr>
  <tr><td>Jan</td><td>$5</td></tr>
</table>`;

describe('FakeTableCaptionFixer', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'fake-caption-fix-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('canFix matches our rule id only', () => {
    const fixer = new FakeTableCaptionFixer(dir);
    expect(fixer.canFix(violation('x.html', 1))).toBe(true);
    expect(fixer.canFix(violation('x.html', 1, 'td-headers-attr'))).toBe(false);
  });

  it('converts a bold banner row into a real <caption> and removes the row', async () => {
    const file = path.join(dir, 'a.html');
    await writeFile(file, BOLD_FIRST_ROW);
    const result = await new FakeTableCaptionFixer(dir).fix(violation(file, 1));

    expect(result.applied).toBe(true);
    expect(result.bucket).toBe('rule-based');
    const out = await readFile(file, 'utf8');
    expect(out).toContain('<caption>Quarterly results</caption>');
    // The banner row's cell markup is gone; the real header row survives.
    expect(out).not.toContain('<strong>Quarterly results</strong>');
    expect(out).toContain('<th>Quarter</th>');
    // The <caption> sits directly after the <table> open tag.
    expect(out).toMatch(/<table><caption>Quarterly results<\/caption>/);
  });

  it('human-flags an adjacent-text fake caption (we will not guess the title)', async () => {
    const file = path.join(dir, 'b.html');
    await writeFile(file, ADJACENT_TEXT);
    const result = await new FakeTableCaptionFixer(dir).fix(violation(file, 2));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
    // File untouched.
    expect(await readFile(file, 'utf8')).toBe(ADJACENT_TEXT);
  });

  it('escapes special characters in the caption text', async () => {
    const file = path.join(dir, 'c.html');
    await writeFile(
      file,
      '<table>\n  <tr><td colspan="2"><b>Sales &amp; margins &lt;FY25&gt;</b></td></tr>\n  <tr><th>A</th><th>B</th></tr>\n</table>',
    );
    const result = await new FakeTableCaptionFixer(dir).fix(violation(file, 1));
    expect(result.applied).toBe(true);
    const out = await readFile(file, 'utf8');
    expect(out).toContain('<caption>Sales &amp; margins &lt;FY25&gt;</caption>');
  });

  it('human-flags when there is no source location', async () => {
    const result = await new FakeTableCaptionFixer(dir).fix(violation(undefined, undefined));
    expect(result.bucket).toBe('human-flagged');
  });

  it('per-node fan-out fixes a bold banner and flags an adjacent table in the same file', async () => {
    const file = path.join(dir, 'multi.html');
    await writeFile(
      file,
      `${BOLD_FIRST_ROW}\n${ADJACENT_TEXT}`,
    );
    // Scan to get the real violation (one entry, two table nodes), then apply the
    // whole registry so perNode fan-out runs exactly as it does in production.
    const violations = await scanFakeTableCaptions(dir);
    expect(violations[0].nodes).toHaveLength(2);
    const results = await buildCoreRegistry(dir).applyAll(violations);
    const applied = results.filter(r => r.applied);
    const flagged = results.filter(r => r.bucket === 'human-flagged');
    expect(applied).toHaveLength(1);
    expect(flagged).toHaveLength(1);
    const out = await readFile(file, 'utf8');
    expect(out).toContain('<caption>Quarterly results</caption>'); // banner converted
    expect(out).toContain('<p><strong>Monthly totals</strong></p>'); // adjacent left for human
  });
});
