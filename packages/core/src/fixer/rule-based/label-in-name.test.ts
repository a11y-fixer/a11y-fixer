import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LabelInNameFixer, reconcileLabelInName } from './label-in-name.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(
  file?: string,
  line?: number,
  id = 'label-content-name-mismatch',
  html = '<button aria-label="Submit">Search</button>',
): A11yViolation {
  return {
    id,
    wcagId: '2.5.3',
    impact: 'serious',
    description: 'Visible text of labels must be part of their accessible name',
    helpUrl: '',
    nodes: [{
      html,
      target: ['button'],
      failureSummary: '',
      sourceFile: file,
      sourceLine: line,
      sourceColumn: 1,
    }],
  };
}

describe('reconcileLabelInName', () => {
  it('prepends the visible text when aria-label omits it', () => {
    expect(reconcileLabelInName('<button aria-label="Submit">Search</button>'))
      .toBe('<button aria-label="Search Submit">Search</button>');
  });

  it('works for links too', () => {
    expect(reconcileLabelInName('<a href="/x" aria-label="Go">Home page</a>'))
      .toBe('<a href="/x" aria-label="Home page Go">Home page</a>');
  });

  it('normalizes single-quoted aria-label to double-quoted output', () => {
    expect(reconcileLabelInName("<button aria-label='Submit'>Search</button>"))
      .toBe('<button aria-label="Search Submit">Search</button>');
  });

  it('strips inner markup from the visible text', () => {
    expect(reconcileLabelInName('<button aria-label="Go"><span>Save</span> now</button>'))
      .toBe('<button aria-label="Save now Go"><span>Save</span> now</button>');
  });

  it('does not double-encode entities already present in the source', () => {
    expect(reconcileLabelInName('<button aria-label="A&amp;B">C &amp; D</button>'))
      .toBe('<button aria-label="C &amp; D A&amp;B">C &amp; D</button>');
  });

  it('escapes a literal double-quote in the visible text', () => {
    expect(reconcileLabelInName('<button aria-label=\'Go\'>Say "hi"</button>'))
      .toBe('<button aria-label="Say &quot;hi&quot; Go">Say "hi"</button>');
  });

  it('returns null when aria-label already contains the visible text (case/space-insensitive)', () => {
    expect(reconcileLabelInName('<button aria-label="Search the site">search</button>')).toBeNull();
  });

  it('returns null when there is no aria-label', () => {
    expect(reconcileLabelInName('<button>Search</button>')).toBeNull();
  });

  it('returns null when there is no inline visible text (void / icon-only control)', () => {
    expect(reconcileLabelInName('<input type="submit" aria-label="Go">')).toBeNull();
    expect(reconcileLabelInName('<button aria-label="Go"><svg></svg></button>')).toBeNull();
  });

  it('returns null when the element close tag is not on the same line', () => {
    expect(reconcileLabelInName('<button aria-label="Go">')).toBeNull();
  });
});

describe('LabelInNameFixer', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'label-in-name-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('canFix matches the axe id, not another id', () => {
    const fixer = new LabelInNameFixer(dir);
    expect(fixer.canFix(violation('x.html', 1))).toBe(true);
    expect(fixer.canFix(violation('x.html', 1, 'label'))).toBe(false);
  });

  it('folds the visible label into aria-label on the recorded line', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, '<main>\n<button aria-label="Submit">Search</button>\n</main>');
    const fixer = new LabelInNameFixer(dir);

    const result = await fixer.fix(violation(file, 2));

    expect(result.applied).toBe(true);
    expect(result.bucket).toBe('rule-based');
    const contents = await readFile(file, 'utf8');
    expect(contents).toContain('<button aria-label="Search Submit">Search</button>');
    expect(contents).toContain('<main>'); // other lines untouched
  });

  it('human-flags when there is no node data', async () => {
    const fixer = new LabelInNameFixer(dir);
    const bare = violation(undefined, undefined);
    bare.nodes = [];
    const result = await fixer.fix(bare);
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags when there is no source location', async () => {
    const fixer = new LabelInNameFixer(dir);
    const result = await fixer.fix(violation(undefined, undefined));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags when the source file cannot be read', async () => {
    const fixer = new LabelInNameFixer(dir);
    const result = await fixer.fix(violation(path.join(dir, 'missing.html'), 1));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags an aria-labelledby mismatch (no aria-label to fold into)', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, '<a aria-labelledby="x">Home</a>');
    const fixer = new LabelInNameFixer(dir);

    const result = await fixer.fix(
      violation(file, 1, 'label-content-name-mismatch', '<a aria-labelledby="x">Home</a>'),
    );
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });
});
