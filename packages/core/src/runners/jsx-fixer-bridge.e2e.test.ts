import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { scanSource } from './scan-source.js';
import { buildCoreRegistry } from '../fixer/defaults.js';

/**
 * End-to-end proof (issue #156) that the deterministic ARIA/role/label fixers
 * now apply on the real static-JSX path: scan a documenso-style `.tsx` fixture
 * with the ESLint runner, drive the core (no-AI) registry over the violations,
 * and assert the source was mechanically repaired and a re-scan is clean.
 */
describe('JSX fixer bridge (ARIA/role/label) — real .tsx fixture', () => {
  let dir: string;
  let file: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'jsx-bridge-'));
    const fixture = path.resolve(
      fileURLToPath(import.meta.url),
      '../../../../../tests/fixtures/BrokenAria.tsx',
    );
    file = path.join(dir, 'BrokenAria.tsx');
    await writeFile(file, await readFile(fixture, 'utf8'));
  });

  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('strips invalid role/aria attrs and wires up the label, leaving dynamic values untouched', async () => {
    const before = await scanSource(dir);
    await buildCoreRegistry(dir).applyAll(before);

    const out = await readFile(file, 'utf8');

    // role/aria hygiene (4.1.2)
    expect(out).not.toContain('role="buton"');
    expect(out).toContain('<div>invalid role</div>');
    expect(out).not.toContain('aria-foobar');
    expect(out).not.toContain('aria-valuenow');
    expect(out).toContain('<div role="button">unsupported aria prop</div>');

    // label association (1.3.1) — JSX htmlFor spelling
    expect(out).toContain('<label htmlFor="full-name">Full Name</label>');
    expect(out).toContain('<input id="full-name" type="text" />');

    // dynamic role is left untouched
    expect(out).toContain('role={dynamicRole}');

    // re-scan: the bridged rules no longer fire
    const after = await scanSource(dir);
    const bridged = new Set([
      'jsx-a11y/aria-role',
      'jsx-a11y/aria-props',
      'jsx-a11y/role-supports-aria-props',
      'a11y-custom/input-must-have-label',
    ]);
    expect(after.filter(v => bridged.has(v.id))).toEqual([]);
  });
});
