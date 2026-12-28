import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { DuplicateIdFixer, deduplicateIds } from './duplicate-id.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(file?: string, line?: number, id = 'duplicate-id-aria'): A11yViolation {
  return {
    id,
    wcagId: '4.1.2',
    impact: 'serious',
    description: 'IDs used in ARIA and labels must be unique',
    helpUrl: '',
    nodes: [{
      html: '<input id="x">',
      target: ['input'],
      failureSummary: '',
      sourceFile: file,
      sourceLine: line,
      sourceColumn: 1,
    }],
  };
}

describe('deduplicateIds', () => {
  it('renames the second of two colliding ids, leaving the first unchanged', () => {
    const src = '<input id="x">\n<input id="x">';
    expect(deduplicateIds(src)).toBe('<input id="x">\n<input id="x-2">');
  });

  it('renames each later collision with incrementing suffixes', () => {
    const src = '<div id="a"></div><div id="a"></div><div id="a"></div>';
    expect(deduplicateIds(src)).toBe('<div id="a"></div><div id="a-2"></div><div id="a-3"></div>');
  });

  it('skips suffixes already taken by an existing id', () => {
    const src = '<div id="a"></div><div id="a-2"></div><div id="a"></div>';
    // "a-2" is taken, so the colliding "a" becomes "a-3".
    expect(deduplicateIds(src)).toBe('<div id="a"></div><div id="a-2"></div><div id="a-3"></div>');
  });

  it('leaves for/aria references pointing at the retained first id', () => {
    const src = '<label for="x">Name</label><input id="x"><input id="x">';
    expect(deduplicateIds(src)).toBe('<label for="x">Name</label><input id="x"><input id="x-2">');
  });

  it('preserves single-quote style and other attributes on the element', () => {
    const src = "<input id='x' type='text'>\n<input id='x' type='email'>";
    expect(deduplicateIds(src)).toBe("<input id='x' type='text'>\n<input id='x-2' type='email'>");
  });

  it('does not mangle an id value that equals the attribute name', () => {
    const src = '<div id="id"></div><div id="id"></div>';
    expect(deduplicateIds(src)).toBe('<div id="id"></div><div id="id-2"></div>');
  });

  it('returns null when every id is unique', () => {
    expect(deduplicateIds('<input id="a"><input id="b">')).toBeNull();
  });

  it('returns null when there are no ids at all', () => {
    expect(deduplicateIds('<input type="text"><div></div>')).toBeNull();
  });
});

describe('DuplicateIdFixer', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'duplicate-id-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('canFix matches the axe id, not another id', () => {
    const fixer = new DuplicateIdFixer(dir);
    expect(fixer.canFix(violation(undefined, undefined, 'duplicate-id-aria'))).toBe(true);
    expect(fixer.canFix(violation(undefined, undefined, 'label'))).toBe(false);
  });

  it('de-duplicates colliding ids across the document', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, '<label for="x">Name</label>\n<input id="x">\n<input id="x">');
    const result = await new DuplicateIdFixer(dir).fix(violation(file, 2));
    expect(result.applied).toBe(true);
    expect(result.bucket).toBe('rule-based');
    const out = await readFile(file, 'utf8');
    expect(out).toBe('<label for="x">Name</label>\n<input id="x">\n<input id="x-2">');
  });

  it('human-flags when there is no node data', async () => {
    const v = violation(undefined, undefined);
    v.nodes = [];
    const result = await new DuplicateIdFixer(dir).fix(v);
    expect(result.applied).toBe(false);
    expect(result.bucket).toBe('human-flagged');
  });

  it('human-flags when there is no source file', async () => {
    const result = await new DuplicateIdFixer(dir).fix(violation(undefined, undefined));
    expect(result.applied).toBe(false);
    expect(result.bucket).toBe('human-flagged');
  });

  it('human-flags when the source file is unreadable', async () => {
    const result = await new DuplicateIdFixer(dir).fix(violation(path.join(dir, 'missing.html'), 1));
    expect(result.applied).toBe(false);
    expect(result.bucket).toBe('human-flagged');
  });

  it('human-flags when ids are already unique (no-op)', async () => {
    const file = path.join(dir, 'unique.html');
    await writeFile(file, '<input id="a"><input id="b">');
    const result = await new DuplicateIdFixer(dir).fix(violation(file, 1));
    expect(result.applied).toBe(false);
    expect(result.bucket).toBe('human-flagged');
  });
});
