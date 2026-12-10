import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { EmptyHeadingFixer, removeEmptyHeading } from './empty-heading.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(file?: string, line?: number, id = 'empty-heading'): A11yViolation {
  return {
    id,
    wcagId: '1.3.1',
    impact: 'moderate',
    description: 'Headings must not be empty',
    helpUrl: '',
    nodes: [{
      html: '<h2></h2>',
      target: ['h2'],
      failureSummary: '',
      sourceFile: file,
      sourceLine: line,
      sourceColumn: 1,
    }],
  };
}

describe('removeEmptyHeading', () => {
  it('removes a strictly empty heading', () => {
    expect(removeEmptyHeading('<h2></h2>')).toBe('');
  });

  it('removes a heading with whitespace-only content', () => {
    expect(removeEmptyHeading('<h3>   </h3>')).toBe('');
  });

  it('removes a heading with attributes', () => {
    expect(removeEmptyHeading('<h1 class="title"></h1>')).toBe('');
  });

  it('removes only the heading, leaving surrounding content', () => {
    expect(removeEmptyHeading('<div><h2></h2><p>Body</p></div>'))
      .toBe('<div><p>Body</p></div>');
  });

  it('returns null when the heading contains child markup (needs a name, not deletion)', () => {
    expect(removeEmptyHeading('<h2><img src="logo.png"></h2>')).toBeNull();
    expect(removeEmptyHeading('<h2><a href="/"></a></h2>')).toBeNull();
  });

  it('returns null when there is no heading on the line', () => {
    expect(removeEmptyHeading('<p>Not a heading</p>')).toBeNull();
  });

  it('does not match mismatched heading levels', () => {
    expect(removeEmptyHeading('<h2></h3>')).toBeNull();
  });
});

describe('EmptyHeadingFixer', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'empty-heading-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('canFix matches only the axe id', () => {
    const fixer = new EmptyHeadingFixer(dir);
    expect(fixer.canFix(violation('x.html', 1))).toBe(true);
    expect(fixer.canFix(violation('x.html', 1, 'heading-order'))).toBe(false);
  });

  it('removes the empty heading on the recorded line', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, '<main>\n<h2></h2>\n<p>Body</p>\n</main>');
    const fixer = new EmptyHeadingFixer(dir);

    const result = await fixer.fix(violation(file, 2));

    expect(result.applied).toBe(true);
    expect(result.bucket).toBe('rule-based');
    const contents = await readFile(file, 'utf8');
    expect(contents).not.toContain('<h2>');
    expect(contents).toContain('<p>Body</p>');
  });

  it('human-flags a heading with child markup', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, '<h2><img src="logo.png"></h2>');
    const fixer = new EmptyHeadingFixer(dir);

    const result = await fixer.fix(violation(file, 1));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
    // file untouched
    expect(await readFile(file, 'utf8')).toBe('<h2><img src="logo.png"></h2>');
  });

  it('human-flags when there is no source location', async () => {
    const fixer = new EmptyHeadingFixer(dir);
    const result = await fixer.fix(violation(undefined, undefined));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });
});
