import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { detectErrorMessage, scanErrorSuggestions, ERROR_SUGGESTION_RULE } from './error-suggestion.js';

describe('detectErrorMessage', () => {
  it('flags a suggestion-less role="alert" message', () => {
    expect(detectErrorMessage('<span role="alert">Invalid</span>')).toBe('Invalid');
    expect(detectErrorMessage('  <div role="alert">Error</div>')).toBe('Error');
  });

  it('flags a suggestion-less aria-live message', () => {
    expect(detectErrorMessage('<p aria-live="assertive">Invalid input</p>')).toBe('Invalid input');
  });

  it('flags a suggestion-less error-class message', () => {
    expect(detectErrorMessage('<span class="form-error">Invalid</span>')).toBe('Invalid');
    expect(detectErrorMessage('<div class="field invalid">Error</div>')).toBe('Error');
  });

  it('passes a message that already suggests a correction', () => {
    expect(detectErrorMessage('<span role="alert">Enter an email like name@example.com</span>')).toBeNull();
    expect(detectErrorMessage('<div class="error">Must be at least 8 characters</div>')).toBeNull();
    expect(detectErrorMessage('<p role="alert">This field is required</p>')).toBeNull();
  });

  it('ignores elements with no error signal', () => {
    expect(detectErrorMessage('<span>Invalid</span>')).toBeNull();
    expect(detectErrorMessage('<p class="hint">Invalid</p>')).toBeNull();
  });

  it('skips an element that wraps child markup (message composed elsewhere)', () => {
    expect(detectErrorMessage('<div role="alert"><strong>Invalid</strong></div>')).toBeNull();
  });

  it('skips an empty error element (whether an error shows at all is 3.3.1’s runtime job)', () => {
    expect(detectErrorMessage('<span role="alert"></span>')).toBeNull();
    expect(detectErrorMessage('<span role="alert">   </span>')).toBeNull();
  });
});

describe('scanErrorSuggestions', () => {
  let dir: string;
  beforeEach(async () => { dir = await mkdtemp(path.join(tmpdir(), 'error-suggestion-')); });
  afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

  it('emits a 3.3.3 violation with a node per suggestion-less message', async () => {
    const file = path.join(dir, 'form.html');
    await writeFile(
      file,
      [
        '<span role="alert">Invalid</span>',
        '<div class="error">Error</div>',
        '<span role="alert">Enter a valid email</span>',
        '<p>Invalid</p>',
      ].join('\n'),
    );
    const violations = await scanErrorSuggestions(dir);

    expect(violations).toHaveLength(1);
    const v = violations[0];
    expect(v.id).toBe(ERROR_SUGGESTION_RULE);
    expect(v.wcagId).toBe('3.3.3');
    // Lines 3 (suggestive) and 4 (no error signal) are not flagged.
    expect(v.nodes).toHaveLength(2);
    expect(v.nodes.map(n => n.sourceLine)).toEqual([1, 2]);
    expect(v.nodes[0].sourceFile).toBe(file);
  });

  it('returns [] when a file has no suggestion-less error messages', async () => {
    await writeFile(path.join(dir, 'ok.html'), '<span role="alert">Enter at least 8 characters</span>');
    expect(await scanErrorSuggestions(dir)).toEqual([]);
  });
});
