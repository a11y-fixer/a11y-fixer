import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { detectVagueHeading, scanVagueHeadings, VAGUE_HEADING_RULE } from './vague-headings.js';

describe('detectVagueHeading', () => {
  it('flags a vague HTML heading', () => {
    expect(detectVagueHeading('<h2>Section</h2>')).toBe('Section');
    expect(detectVagueHeading('  <h1 class="x">More info</h1>')).toBe('More info');
  });

  it('flags a vague label', () => {
    expect(detectVagueHeading('<label for="x">Field</label>')).toBe('Field');
  });

  it('flags a vague Markdown heading', () => {
    expect(detectVagueHeading('## Details')).toBe('Details');
    expect(detectVagueHeading('# Untitled')).toBe('Untitled');
  });

  it('strips a trailing ATX closing-hash sequence', () => {
    expect(detectVagueHeading('## Section ##')).toBe('Section');
    expect(detectVagueHeading('## Pricing plans ##')).toBeNull(); // descriptive, still not flagged
  });

  it('passes a descriptive heading', () => {
    expect(detectVagueHeading('<h2>Shipping address</h2>')).toBeNull();
    expect(detectVagueHeading('## Pricing plans')).toBeNull();
  });

  it('skips a heading that wraps child markup (name comes from there)', () => {
    expect(detectVagueHeading('<h2><a href="/">Section</a></h2>')).toBeNull();
    expect(detectVagueHeading('<h2><img src="logo.png" alt=""></h2>')).toBeNull();
  });

  it('skips an empty heading (that is 1.3.1’s job, not 2.4.6)', () => {
    expect(detectVagueHeading('<h2></h2>')).toBeNull();
    expect(detectVagueHeading('<h2>   </h2>')).toBeNull();
  });

  it('ignores non-heading lines', () => {
    expect(detectVagueHeading('<p>Section</p>')).toBeNull();
    expect(detectVagueHeading('const section = 1;')).toBeNull();
  });
});

describe('scanVagueHeadings', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'vague-headings-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('emits a 2.4.6 violation with a node per vague heading/label', async () => {
    const file = path.join(dir, 'page.html');
    await writeFile(file, '<h1>Welcome to Acme</h1>\n<h2>Section</h2>\n<label>Info</label>\n<h2>Pricing plans</h2>');
    const violations = await scanVagueHeadings(dir);

    expect(violations).toHaveLength(1);
    const v = violations[0];
    expect(v.id).toBe(VAGUE_HEADING_RULE);
    expect(v.wcagId).toBe('2.4.6');
    // "Welcome to Acme" and "Pricing plans" are descriptive; only the two vague ones flag.
    expect(v.nodes).toHaveLength(2);
    expect(v.nodes.map(n => n.sourceLine)).toEqual([2, 3]);
    expect(v.nodes[0].sourceFile).toBe(file);
  });

  it('returns [] when a file has no vague headings', async () => {
    await writeFile(path.join(dir, 'ok.md'), '# Shipping address\n## Payment details');
    expect(await scanVagueHeadings(dir)).toEqual([]);
  });
});
