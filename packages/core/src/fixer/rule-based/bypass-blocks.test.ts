import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { BypassBlocksFixer, addSkipLink } from './bypass-blocks.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(file?: string, line?: number, id = 'bypass'): A11yViolation {
  return {
    id,
    wcagId: '2.4.1',
    impact: 'serious',
    description: 'Page must have means to bypass repeated blocks',
    helpUrl: '',
    nodes: [
      {
        html: '<body>',
        target: ['body'],
        failureSummary: '',
        sourceFile: file,
        sourceLine: line,
        sourceColumn: 1,
      },
    ],
  };
}

const PAGE_WITH_MAIN =
  '<html>\n<body>\n<nav>menu</nav>\n<main>\n<h1>Hi</h1>\n</main>\n</body>\n</html>';

describe('addSkipLink', () => {
  it('inserts a skip link as the first body child, targeting <main>', () => {
    const out = addSkipLink(PAGE_WITH_MAIN);
    expect(out).not.toBeNull();
    expect(out).toContain('<a href="#main-content" class="skip-link">Skip to main content</a>');
    // The skip link comes immediately after the <body> open tag.
    expect(out!.indexOf('skip-link')).toBeLessThan(out!.indexOf('<nav>'));
  });

  it('gives an unnamed <main> the default id', () => {
    const out = addSkipLink(PAGE_WITH_MAIN);
    expect(out).toContain('<main id="main-content">');
  });

  it('reuses an existing <main> id instead of adding one', () => {
    const page = '<body><main id="content"><h1>Hi</h1></main></body>';
    const out = addSkipLink(page);
    expect(out).toContain('href="#content"');
    expect(out).toContain('<main id="content">');
    expect(out).not.toContain('main-content');
  });

  it('returns null when there is no <body>', () => {
    expect(addSkipLink('<main><h1>Hi</h1></main>')).toBeNull();
  });

  it('returns null when there is no <main> landmark', () => {
    expect(addSkipLink('<body><div><h1>Hi</h1></div></body>')).toBeNull();
  });

  it('returns null when a skip link is already present', () => {
    const page =
      '<body><a href="#main" class="skip-link">Skip</a><main id="main">x</main></body>';
    expect(addSkipLink(page)).toBeNull();
  });
});

describe('BypassBlocksFixer', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'bypass-blocks-'));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it('canFix matches bypass and skip-link, not another id', () => {
    const fixer = new BypassBlocksFixer(dir);
    expect(fixer.canFix(violation('x.html', 2))).toBe(true);
    expect(fixer.canFix(violation('x.html', 2, 'skip-link'))).toBe(true);
    expect(fixer.canFix(violation('x.html', 2, 'document-title'))).toBe(false);
  });

  it('adds the skip link to the file', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, PAGE_WITH_MAIN);
    const fixer = new BypassBlocksFixer(dir);

    const result = await fixer.fix(violation(file, 2));

    expect(result.applied).toBe(true);
    expect(result.bucket).toBe('rule-based');
    const contents = await readFile(file, 'utf8');
    expect(contents).toContain('<a href="#main-content" class="skip-link">Skip to main content</a>');
    expect(contents).toContain('<main id="main-content">');
  });

  it('human-flags when there is no node data', async () => {
    const fixer = new BypassBlocksFixer(dir);
    const bare = violation(undefined, undefined);
    bare.nodes = [];
    const result = await fixer.fix(bare);
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags when there is no source file', async () => {
    const fixer = new BypassBlocksFixer(dir);
    const result = await fixer.fix(violation(undefined, undefined));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags when the source file cannot be read', async () => {
    const fixer = new BypassBlocksFixer(dir);
    const result = await fixer.fix(violation(path.join(dir, 'missing.html'), 1));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags a page with no <main> landmark', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, '<html><body><div><h1>Hi</h1></div></body></html>');
    const fixer = new BypassBlocksFixer(dir);
    const result = await fixer.fix(violation(file, 1));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });
});
