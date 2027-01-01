import { describe, it, expect } from 'vitest';
import { detectNonDescriptiveLink, LINK_ONLY_PURPOSE_RULE } from './link-purpose-link-only.js';

describe('detectNonDescriptiveLink (2.4.9)', () => {
  it('flags generic HTML link text', () => {
    expect(detectNonDescriptiveLink('<a href="/pricing">read more</a>')).toBe('read more');
    expect(detectNonDescriptiveLink('<a href="/x">click here</a>')).toBe('click here');
  });

  it('flags empty HTML link text', () => {
    expect(detectNonDescriptiveLink('<a href="/pricing"></a>')).toBe('');
  });

  it('flags generic Markdown link text', () => {
    expect(detectNonDescriptiveLink('See [here](/pricing) for details.')).toBe('here');
  });

  it('flags a bare URL used as its own visible text', () => {
    expect(detectNonDescriptiveLink('<a href="https://example.com">https://example.com</a>')).toBe(
      'https://example.com',
    );
  });

  it('does NOT flag descriptive link text', () => {
    expect(detectNonDescriptiveLink('<a href="/pricing">Enterprise pricing plans</a>')).toBeNull();
    expect(detectNonDescriptiveLink('Read the [Q3 revenue report](/q3).')).toBeNull();
  });

  it('skips a link that wraps child markup (name comes from there)', () => {
    expect(detectNonDescriptiveLink('<a href="/x"><img src="a.png" alt="Home"></a>')).toBeNull();
  });

  it('returns null for a line with no link', () => {
    expect(detectNonDescriptiveLink('<p>Just a paragraph</p>')).toBeNull();
  });

  it('exposes the rule id', () => {
    expect(LINK_ONLY_PURPOSE_RULE).toBe('link-only-purpose');
  });
});
