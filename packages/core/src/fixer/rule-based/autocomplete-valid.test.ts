import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import {
  AutocompleteValidFixer,
  correctAutocomplete,
  fixAutocompleteLine,
} from './autocomplete-valid.js';
import type { A11yViolation } from '../../detector/index.js';

function violation(file?: string, line?: number, id = 'autocomplete-valid'): A11yViolation {
  return {
    id,
    wcagId: '1.3.5',
    impact: 'serious',
    description: 'autocomplete attribute must be valid',
    helpUrl: '',
    nodes: [{
      html: '<input autocomplete="fname">',
      target: ['input'],
      failureSummary: '',
      sourceFile: file,
      sourceLine: line,
      sourceColumn: 1,
    }],
  };
}

describe('correctAutocomplete', () => {
  it('maps a well-known alias to the valid token', () => {
    expect(correctAutocomplete('fname')).toBe('given-name');
    expect(correctAutocomplete('lastname')).toBe('family-name');
    expect(correctAutocomplete('e-mail')).toBe('email');
    expect(correctAutocomplete('zip')).toBe('postal-code');
    expect(correctAutocomplete('phone')).toBe('tel');
  });

  it('lowercases a valid token in the wrong case', () => {
    expect(correctAutocomplete('Email')).toBe('email');
    expect(correctAutocomplete('GIVEN-NAME')).toBe('given-name');
  });

  it('returns null for an already-valid, correctly-cased token (no-op)', () => {
    expect(correctAutocomplete('email')).toBeNull();
    expect(correctAutocomplete('current-password')).toBeNull();
  });

  it('returns null for a compound value it cannot disambiguate', () => {
    expect(correctAutocomplete('shipping postal-code')).toBeNull();
  });

  it('returns null for an unknown token', () => {
    expect(correctAutocomplete('wibble')).toBeNull();
  });

  it('returns null for an ambiguous token deliberately left out of the table', () => {
    expect(correctAutocomplete('password')).toBeNull();
  });
});

describe('fixAutocompleteLine', () => {
  it('rewrites the autocomplete value on the line', () => {
    expect(fixAutocompleteLine('<input name="f" autocomplete="fname">'))
      .toBe('<input name="f" autocomplete="given-name">');
  });

  it('handles single quotes', () => {
    expect(fixAutocompleteLine("<input autocomplete='zip'>"))
      .toBe('<input autocomplete="postal-code">');
  });

  it('returns null when there is no autocomplete attribute', () => {
    expect(fixAutocompleteLine('<input name="f">')).toBeNull();
  });

  it('returns null when the token cannot be corrected deterministically', () => {
    expect(fixAutocompleteLine('<input autocomplete="wibble">')).toBeNull();
  });
});

describe('AutocompleteValidFixer', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'autocomplete-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('canFix matches only the axe id', () => {
    const fixer = new AutocompleteValidFixer(dir);
    expect(fixer.canFix(violation('x.html', 1))).toBe(true);
    expect(fixer.canFix(violation('x.html', 1, 'label'))).toBe(false);
  });

  it('corrects the token on the recorded line', async () => {
    const file = path.join(dir, 'form.html');
    await writeFile(file, '<form>\n<input autocomplete="fname">\n</form>');
    const fixer = new AutocompleteValidFixer(dir);

    const result = await fixer.fix(violation(file, 2));

    expect(result.applied).toBe(true);
    expect(result.bucket).toBe('rule-based');
    const contents = await readFile(file, 'utf8');
    expect(contents).toContain('autocomplete="given-name"');
    expect(contents).toContain('<form>');
  });

  it('human-flags an unknown token', async () => {
    const file = path.join(dir, 'form.html');
    await writeFile(file, '<input autocomplete="wibble">');
    const fixer = new AutocompleteValidFixer(dir);

    const result = await fixer.fix(violation(file, 1));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });

  it('human-flags when there is no source location', async () => {
    const fixer = new AutocompleteValidFixer(dir);
    const result = await fixer.fix(violation(undefined, undefined));
    expect(result.bucket).toBe('human-flagged');
    expect(result.applied).toBe(false);
  });
});
