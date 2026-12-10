import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { FrameTitleUniqueFixer, disambiguateFrameTitle } from './frame-title-unique.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(file?: string, line?: number, id = 'frame-title-unique'): A11yViolation {
  return {
    id,
    wcagId: '4.1.2',
    impact: 'serious',
    description: 'Frames must have unique titles',
    helpUrl: '',
    nodes: [{
      html: '<iframe title="Advertisement" src="/ads/banner.html"></iframe>',
      target: ['iframe'],
      failureSummary: '',
      sourceFile: file,
      sourceLine: line,
      sourceColumn: 1,
    }],
  };
}

describe('disambiguateFrameTitle', () => {
  it('appends a suffix derived from src', () => {
    expect(disambiguateFrameTitle('<iframe title="Advertisement" src="/ads/banner.html"></iframe>'))
      .toBe('<iframe title="Advertisement (banner)" src="/ads/banner.html"></iframe>');
  });

  it('falls back to name when there is no usable src', () => {
    expect(disambiguateFrameTitle('<iframe title="Ad" name="sidebar"></iframe>'))
      .toBe('<iframe title="Ad (sidebar)" name="sidebar"></iframe>');
  });

  it('returns null when the frame has no title (frame-title handles that)', () => {
    expect(disambiguateFrameTitle('<iframe src="/a/b.html"></iframe>')).toBeNull();
  });

  it('returns null when the title is empty', () => {
    expect(disambiguateFrameTitle('<iframe title="" src="/a/b.html"></iframe>')).toBeNull();
  });

  it('returns null when no distinct suffix can be derived', () => {
    expect(disambiguateFrameTitle('<iframe title="Ad" src="/"></iframe>')).toBeNull();
  });

  it('is idempotent — does not re-append a suffix already present', () => {
    expect(disambiguateFrameTitle('<iframe title="Advertisement (banner)" src="/ads/banner.html"></iframe>'))
      .toBeNull();
  });

  it('returns null when there is no frame on the line', () => {
    expect(disambiguateFrameTitle('<div title="x">no frame</div>')).toBeNull();
  });
});

describe('FrameTitleUniqueFixer', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'frame-unique-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('canFix matches only the axe id', () => {
    const fixer = new FrameTitleUniqueFixer(dir);
    expect(fixer.canFix(violation('x.html', 1))).toBe(true);
    expect(fixer.canFix(violation('x.html', 1, 'frame-title'))).toBe(false);
  });

  it('disambiguates the title on the recorded line', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, '<main>\n<iframe title="Advertisement" src="/ads/banner.html"></iframe>\n</main>');
    const fixer = new FrameTitleUniqueFixer(dir);

    const result = await fixer.fix(violation(file, 2));

    expect(result.applied).toBe(true);
    expect(result.bucket).toBe('rule-based');
    const contents = await readFile(file, 'utf8');
    expect(contents).toContain('title="Advertisement (banner)"');
    expect(contents).toContain('<main>');
  });

  it('human-flags when no distinct suffix can be derived', async () => {
    const file = path.join(dir, 'index.html');
    await writeFile(file, '<iframe title="Ad" src="/"></iframe>');
    const fixer = new FrameTitleUniqueFixer(dir);

    const result = await fixer.fix(violation(file, 1));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags when there is no source location', async () => {
    const fixer = new FrameTitleUniqueFixer(dir);
    const result = await fixer.fix(violation(undefined, undefined));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });
});
