import { describe, it, expect, vi } from 'vitest';
import path from 'node:path';
import type { A11yViolation } from '@a11y-fixer/core';
import { scanFile, scanRepo, isHtmlFile } from './scan.js';

function violation(nodes: Partial<A11yViolation['nodes'][number]>[]): A11yViolation {
  return {
    id: 'image-alt',
    wcagId: '1.1.1',
    impact: 'critical',
    description: 'Images must have alternate text',
    helpUrl: 'https://example.com',
    nodes: nodes.map((n) => ({
      html: '<img>',
      target: ['img'],
      failureSummary: 'fix it',
      ...n,
    })),
  };
}

describe('isHtmlFile', () => {
  it('matches .html/.htm case-insensitively', () => {
    expect(isHtmlFile('a.html')).toBe(true);
    expect(isHtmlFile('a.HTM')).toBe(true);
    expect(isHtmlFile('a.tsx')).toBe(false);
  });
});

describe('scanRepo', () => {
  it('passes no options in jsx mode (no browser)', async () => {
    const scan = vi.fn(async () => []);
    await scanRepo(scan as never, 'some/dir', 'jsx');
    expect(scan).toHaveBeenCalledWith(path.resolve('some/dir'), {});
  });

  it('sets html option in html mode', async () => {
    const scan = vi.fn(async () => []);
    await scanRepo(scan as never, 'some/dir', 'html');
    expect(scan).toHaveBeenCalledWith(path.resolve('some/dir'), { html: true });
  });

  it('passes the url in url mode', async () => {
    const scan = vi.fn(async () => []);
    await scanRepo(scan as never, 'some/dir', 'url', 'https://x.test');
    expect(scan).toHaveBeenCalledWith(path.resolve('some/dir'), { url: 'https://x.test' });
  });
});

describe('scanFile', () => {
  it('scans the parent dir and keeps only nodes in the target file', async () => {
    const target = path.resolve('src/Page.tsx');
    const other = path.resolve('src/Other.tsx');
    const scan = vi.fn(async () => [
      violation([
        { sourceFile: target, sourceLine: 10 },
        { sourceFile: other, sourceLine: 3 },
      ]),
    ]);
    const result = await scanFile(scan as never, 'src/Page.tsx');
    expect(scan).toHaveBeenCalledWith(path.dirname(target), { html: false });
    expect(result).toHaveLength(1);
    expect(result[0].nodes).toHaveLength(1);
    expect(result[0].nodes[0].sourceFile).toBe(target);
  });

  it('drops violations with no node in the file', async () => {
    const other = path.resolve('src/Other.tsx');
    const scan = vi.fn(async () => [violation([{ sourceFile: other, sourceLine: 3 }])]);
    const result = await scanFile(scan as never, 'src/Page.tsx');
    expect(result).toEqual([]);
  });

  it('uses the html runner for .html files', async () => {
    const scan = vi.fn(async () => []);
    await scanFile(scan as never, 'public/index.html');
    expect(scan).toHaveBeenCalledWith(path.dirname(path.resolve('public/index.html')), { html: true });
  });
});
