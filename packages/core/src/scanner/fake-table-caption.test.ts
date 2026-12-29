import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { scanFakeTableCaptions, FAKE_TABLE_CAPTION_RULE } from './fake-table-caption.js';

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

const HAS_CAPTION = `<table>
  <caption>Quarterly results</caption>
  <tr><td colspan="2"><strong>Quarterly results</strong></td></tr>
  <tr><th>Quarter</th><th>Revenue</th></tr>
</table>`;

const PLAIN_TABLE = `<table>
  <tr><th>Name</th><th>Role</th></tr>
  <tr><td>Ada</td><td>Engineer</td></tr>
</table>`;

describe('scanFakeTableCaptions', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'fake-caption-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('flags a bold first-row banner as a candidate at the table line', async () => {
    const file = path.join(dir, 'a.html');
    await writeFile(file, BOLD_FIRST_ROW);
    const violations = await scanFakeTableCaptions(dir);
    expect(violations).toHaveLength(1);
    const v = violations[0];
    expect(v.id).toBe(FAKE_TABLE_CAPTION_RULE);
    expect(v.wcagId).toBe('1.3.1');
    expect(v.nodes).toHaveLength(1);
    expect(v.nodes[0].sourceFile).toBe(file);
    expect(v.nodes[0].sourceLine).toBe(1);
  });

  it('flags a wholly-bolded paragraph immediately above a table', async () => {
    await writeFile(path.join(dir, 'b.html'), ADJACENT_TEXT);
    const violations = await scanFakeTableCaptions(dir);
    expect(violations).toHaveLength(1);
    expect(violations[0].nodes[0].sourceLine).toBe(2); // the <table>, not the <p>
  });

  it('does not flag a table that already has a real <caption>', async () => {
    await writeFile(path.join(dir, 'c.html'), HAS_CAPTION);
    expect(await scanFakeTableCaptions(dir)).toEqual([]);
  });

  it('does not flag a plain data table (false-positive guard)', async () => {
    await writeFile(path.join(dir, 'd.html'), PLAIN_TABLE);
    expect(await scanFakeTableCaptions(dir)).toEqual([]);
  });

  it('does not flag a single-column table whose first cell is bold (not full-width)', async () => {
    await writeFile(
      path.join(dir, 'e.html'),
      '<table>\n  <tr><td><strong>Notes</strong></td></tr>\n  <tr><td>a</td></tr>\n</table>',
    );
    expect(await scanFakeTableCaptions(dir)).toEqual([]);
  });
});
