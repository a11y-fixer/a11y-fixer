import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  detectKeyShortcut,
  scanCharacterKeyShortcuts,
  CHARACTER_KEY_SHORTCUT_RULE,
} from './character-key-shortcut.js';

describe('detectKeyShortcut', () => {
  it('flags a JSX onKeyDown handler comparing e.key to a single character', () => {
    expect(detectKeyShortcut("onKeyDown={e => { if (e.key === 's') focusSearch(); }}")).toBe('s');
    expect(detectKeyShortcut('<input onKeyPress={e => e.key === \'/\' && open()} />')).toBe('/');
  });

  it('flags an addEventListener keydown handler', () => {
    expect(detectKeyShortcut("addEventListener('keydown', e => { if (e.key === 'g') go(); })")).toBe('g');
  });

  it('flags a .onkeydown property assignment', () => {
    expect(detectKeyShortcut("el.onkeyup = e => { if (e.code === 'a') act(); };")).toBe('a');
  });

  it('flags a printable keyCode comparison', () => {
    expect(detectKeyShortcut("document.onkeydown = e => { if (e.keyCode === 83) save(); };")).toBe('code:83');
  });

  it('ignores named (multi-character) keys', () => {
    expect(detectKeyShortcut("onKeyDown={e => e.key === 'Enter' && submit()}")).toBeNull();
    expect(detectKeyShortcut("onKeyDown={e => e.key === 'Escape' && close()}")).toBeNull();
    expect(detectKeyShortcut("onKeyDown={e => e.key === 'ArrowUp' && up()}")).toBeNull();
  });

  it('ignores modifier-gated shortcuts (exempt from 2.1.4)', () => {
    expect(detectKeyShortcut("onKeyDown={e => { if (e.ctrlKey && e.key === 's') save(); }}")).toBeNull();
    expect(detectKeyShortcut("addEventListener('keydown', e => e.metaKey && e.key === 'k' && open())")).toBeNull();
  });

  it('ignores a non-printable keyCode', () => {
    // 13 = Enter, 27 = Escape — outside the printable ranges.
    expect(detectKeyShortcut("document.onkeydown = e => { if (e.keyCode === 13) submit(); };")).toBeNull();
  });

  it('ignores lines that are not key handlers', () => {
    expect(detectKeyShortcut("if (status === 's') render();")).toBeNull();
    expect(detectKeyShortcut('const key = "s";')).toBeNull();
    expect(detectKeyShortcut('')).toBeNull();
  });
});

describe('scanCharacterKeyShortcuts', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'character-key-shortcut-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('emits a 2.1.4 violation with a node per flagged line', async () => {
    const file = path.join(dir, 'search.tsx');
    await writeFile(
      file,
      [
        "<input onKeyDown={e => { if (e.key === 's') focusSearch(); }} />", // flag
        "window.addEventListener('keydown', e => e.key === '/' && open());", // flag
        "<button onKeyDown={e => { if (e.ctrlKey && e.key === 'p') print(); }} />", // modifier → skip
        "<form onKeyDown={e => e.key === 'Enter' && submit()} />", // named key → skip
        "const label = 'x';", // not a handler → skip
      ].join('\n'),
    );
    const violations = await scanCharacterKeyShortcuts(dir);

    expect(violations).toHaveLength(1);
    const v = violations[0];
    expect(v.id).toBe(CHARACTER_KEY_SHORTCUT_RULE);
    expect(v.wcagId).toBe('2.1.4');
    expect(v.nodes).toHaveLength(2);
    expect(v.nodes.map(n => n.sourceLine)).toEqual([1, 2]);
    expect(v.nodes[0].sourceFile).toBe(file);
  });

  it('returns [] when a file has no single-character key shortcuts', async () => {
    await writeFile(
      path.join(dir, 'ok.ts'),
      "document.onkeydown = e => { if (e.ctrlKey && e.key === 's') save(); };",
    );
    expect(await scanCharacterKeyShortcuts(dir)).toEqual([]);
  });
});
