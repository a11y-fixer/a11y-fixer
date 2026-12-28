import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { LandmarkOneMainFixer, ensureOneMain } from './landmark-one-main.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(file?: string, line?: number, id = 'landmark-one-main'): A11yViolation {
  return {
    id,
    wcagId: '1.3.1',
    impact: 'moderate',
    description: 'Document should have one main landmark',
    helpUrl: '',
    nodes: [
      {
        html: '<div class="content">',
        target: ['.content'],
        failureSummary: '',
        sourceFile: file,
        sourceLine: line,
        sourceColumn: 1,
      },
    ],
  };
}

const ZERO_MAIN_ONE_WRAPPER =
  '<html>\n<body>\n<div class="content">\n<h1>Hi</h1>\n</div>\n</body>\n</html>';

describe('ensureOneMain', () => {
  it('promotes the sole generic top-level wrapper to <main>', () => {
    const out = ensureOneMain(ZERO_MAIN_ONE_WRAPPER);
    expect(out).not.toBeNull();
    expect(out).toContain('<main class="content">');
    expect(out).toContain('</main>');
    expect(out).not.toContain('<div class="content">');
    expect(out).toContain('<h1>Hi</h1>'); // content preserved
  });

  it('promotes a <section> wrapper too', () => {
    const out = ensureOneMain('<body><section><h1>Hi</h1></section></body>');
    expect(out).toContain('<main>');
    expect(out).toContain('</main>');
  });

  it('returns null when exactly one <main> already exists', () => {
    expect(ensureOneMain('<body><main><h1>Hi</h1></main></body>')).toBeNull();
  });

  it('returns null when a role="main" landmark already exists', () => {
    expect(ensureOneMain('<body><div role="main"><h1>Hi</h1></div></body>')).toBeNull();
  });

  it('returns null when there are multiple main landmarks', () => {
    expect(ensureOneMain('<body><main>a</main><main>b</main></body>')).toBeNull();
  });

  it('returns null when <body> has more than one top-level element', () => {
    expect(ensureOneMain('<body><div>a</div><div>b</div></body>')).toBeNull();
  });

  it('returns null when the single wrapper is not a generic container', () => {
    expect(ensureOneMain('<body><nav><a href="#">x</a></nav></body>')).toBeNull();
  });

  it('returns null when the single wrapper already carries a role', () => {
    expect(ensureOneMain('<body><div role="banner"><h1>Hi</h1></div></body>')).toBeNull();
  });
});

describe('LandmarkOneMainFixer', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'landmark-one-main-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('canFix matches landmark-one-main, not another id', () => {
    const fixer = new LandmarkOneMainFixer(dir);
    expect(fixer.canFix(violation('x.html', 2))).toBe(true);
    expect(fixer.canFix(violation('x.html', 2, 'region'))).toBe(false);
  });

  it('promotes the wrapper to <main> in the file', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, ZERO_MAIN_ONE_WRAPPER);
    const fixer = new LandmarkOneMainFixer(dir);

    const result = await fixer.fix(violation(file, 3));

    expect(result.applied).toBe(true);
    expect(result.bucket).toBe('rule-based');
    const contents = await readFile(file, 'utf8');
    expect(contents).toContain('<main class="content">');
    expect(contents).not.toContain('<div class="content">');
  });

  it('human-flags when there is no node data', async () => {
    const fixer = new LandmarkOneMainFixer(dir);
    const bare = violation(undefined, undefined);
    bare.nodes = [];
    const result = await fixer.fix(bare);
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags when there is no source file', async () => {
    const fixer = new LandmarkOneMainFixer(dir);
    const result = await fixer.fix(violation(undefined, undefined));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags when the source file cannot be read', async () => {
    const fixer = new LandmarkOneMainFixer(dir);
    const result = await fixer.fix(violation(path.join(dir, 'missing.html'), 1));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags an ambiguous page (multiple top-level blocks)', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, '<html><body><div>a</div><div>b</div></body></html>');
    const fixer = new LandmarkOneMainFixer(dir);
    const result = await fixer.fix(violation(file, 1));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
    // file is untouched
    expect(await readFile(file, 'utf8')).toContain('<div>a</div>');
  });
});
