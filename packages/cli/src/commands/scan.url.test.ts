import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import path from 'node:path';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import type { A11yViolation } from '@a11y-fixer/core';

const cwdResolved = path.resolve('.');

// The --url path delegates to core's scanSource (which drives a real browser);
// mock it so the CLI's dispatch + output can be tested offline. The rest of the
// core barrel stays real via importActual.
const scanSourceMock = vi.hoisted(() => vi.fn());
vi.mock('@a11y-fixer/core', async (importActual) => {
  const actual = await importActual<typeof import('@a11y-fixer/core')>();
  return { ...actual, scanSource: scanSourceMock };
});

import { scanCommand } from './scan.js';

async function captureOutput(fn: () => Promise<unknown>): Promise<string> {
  const lines: string[] = [];
  const push = (...args: unknown[]) => void lines.push(args.map(String).join(' '));
  const logSpy = vi.spyOn(console, 'log').mockImplementation(push);
  const errSpy = vi.spyOn(console, 'error').mockImplementation(push);
  try {
    await fn();
  } finally {
    logSpy.mockRestore();
    errSpy.mockRestore();
  }
  return lines.join('\n');
}

function axeViolation(wcagId: string): A11yViolation {
  return {
    id: 'color-contrast',
    wcagId,
    impact: 'serious',
    description: 'elements must have sufficient color contrast',
    helpUrl: 'https://dequeuniversity.com/rules/axe/color-contrast',
    nodes: [{ html: '<span>x</span>', target: ['span'], failureSummary: '' }],
  };
}

describe('scan command --url (axe path)', () => {
  beforeEach(() => { scanSourceMock.mockReset(); });
  afterEach(() => { vi.clearAllMocks(); });

  it('scans the URL via scanSource and reports violations with help links', async () => {
    scanSourceMock.mockResolvedValue([axeViolation('1.4.3')]);

    const out = await captureOutput(() =>
      scanCommand().parseAsync(['.', '--url', 'http://localhost:3000'], { from: 'user' }),
    );

    expect(scanSourceMock).toHaveBeenCalledWith(cwdResolved, expect.objectContaining({ url: 'http://localhost:3000' }));
    expect(out).toContain('with axe-core');
    expect(out).toMatch(/WCAG 1\.4\.3/);
    // No source location on the node → the help URL is shown as a fallback.
    expect(out).toContain('https://dequeuniversity.com/rules/axe/color-contrast');
  });

  it('reports no violations when the URL scan is clean', async () => {
    scanSourceMock.mockResolvedValue([]);

    const out = await captureOutput(() =>
      scanCommand().parseAsync(['.', '--url', 'http://localhost:3000'], { from: 'user' }),
    );

    expect(out).toContain('No accessibility violations found.');
  });

  it('forces the static path (url undefined) when --static is passed with --url', async () => {
    scanSourceMock.mockResolvedValue([]);

    await captureOutput(() =>
      scanCommand().parseAsync(['.', '--static', '--url', 'http://localhost:3000'], { from: 'user' }),
    );

    // --static suppresses the URL, so scanSource is invoked without one.
    expect(scanSourceMock).toHaveBeenCalledWith(cwdResolved, expect.objectContaining({ url: undefined }));
  });
});

describe('scan command --sensory (1.3.3 candidate detector)', () => {
  let dir: string;
  beforeEach(async () => {
    scanSourceMock.mockReset();
    scanSourceMock.mockResolvedValue([]); // isolate the sensory path (real scanSensoryInstructions)
    dir = await mkdtemp(path.join(tmpdir(), 'cli-sensory-'));
  });
  afterEach(async () => {
    vi.clearAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it('also scans text files and reports a 1.3.3 sensory-instruction violation', async () => {
    await writeFile(
      path.join(dir, 'help.html'),
      '<html><body><p>To save, click the green button on the right.</p></body></html>',
    );
    const out = await captureOutput(() =>
      scanCommand().parseAsync([dir, '--sensory'], { from: 'user' }),
    );
    expect(out).toContain('sensory-characteristics instructions');
    expect(out).toMatch(/WCAG 1\.3\.3/);
  });
});

describe('scan command --descriptive (2.4.6 candidate detector)', () => {
  let dir: string;
  beforeEach(async () => {
    scanSourceMock.mockReset();
    scanSourceMock.mockResolvedValue([]); // isolate the descriptive path (real scanVagueHeadings)
    dir = await mkdtemp(path.join(tmpdir(), 'cli-descriptive-'));
  });
  afterEach(async () => {
    vi.clearAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it('also scans markup files and reports a 2.4.6 vague-heading violation', async () => {
    await writeFile(
      path.join(dir, 'page.html'),
      '<html><body><h2>Section</h2><p>body</p></body></html>',
    );
    const out = await captureOutput(() =>
      scanCommand().parseAsync([dir, '--descriptive'], { from: 'user' }),
    );
    expect(out).toContain('vague headings/labels');
    expect(out).toMatch(/WCAG 2\.4\.6/);
  });
});

describe('scan command --errors (3.3.3 candidate detector)', () => {
  let dir: string;
  beforeEach(async () => {
    scanSourceMock.mockReset();
    scanSourceMock.mockResolvedValue([]); // isolate the errors path (real scanErrorSuggestions)
    dir = await mkdtemp(path.join(tmpdir(), 'cli-errors-'));
  });
  afterEach(async () => {
    vi.clearAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it('also scans markup files and reports a 3.3.3 suggestion-less error violation', async () => {
    await writeFile(
      path.join(dir, 'form.html'),
      '<html>\n<body>\n<form>\n<span role="alert">Invalid</span>\n</form>\n</body>\n</html>',
    );
    const out = await captureOutput(() =>
      scanCommand().parseAsync([dir, '--errors'], { from: 'user' }),
    );
    expect(out).toContain('error messages without suggestions');
    expect(out).toMatch(/WCAG 3\.3\.3/);
  });
});

describe('scan command --shortcuts (2.1.4 candidate detector)', () => {
  let dir: string;
  beforeEach(async () => {
    scanSourceMock.mockReset();
    scanSourceMock.mockResolvedValue([]); // isolate the shortcuts path (real scanCharacterKeyShortcuts)
    dir = await mkdtemp(path.join(tmpdir(), 'cli-shortcuts-'));
  });
  afterEach(async () => {
    vi.clearAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it('also scans source files and reports a 2.1.4 single-character shortcut violation', async () => {
    await writeFile(
      path.join(dir, 'search.tsx'),
      "export const Search = () => <input onKeyDown={e => { if (e.key === 's') focusSearch(); }} />;\n",
    );
    const out = await captureOutput(() =>
      scanCommand().parseAsync([dir, '--shortcuts'], { from: 'user' }),
    );
    expect(out).toContain('single-character key shortcuts');
    expect(out).toMatch(/WCAG 2\.1\.4/);
  });
});
