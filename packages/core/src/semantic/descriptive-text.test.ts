import { describe, it, expect } from 'vitest';
import {
  DESCRIPTIVE_TEXT_CRITERION,
  isVague,
  descriptiveTextVeto,
} from './descriptive-text.js';

describe('isVague', () => {
  it('flags text made solely of vague words', () => {
    expect(isVague('Section')).toBe(true);
    expect(isVague('More info')).toBe(true);
    expect(isVague('Untitled')).toBe(true);
    expect(isVague('Click here')).toBe(true);
    expect(isVague('Section 2')).toBe(true); // a bare number is not a topic
    expect(isVague('More details')).toBe(true);
  });

  it('passes text with a real content word', () => {
    expect(isVague('Shipping address')).toBe(false);
    expect(isVague('Billing details')).toBe(false); // "billing" is a real topic
    expect(isVague('Pricing')).toBe(false);
    expect(isVague('Account settings')).toBe(false);
  });

  it('does not flag borderline-but-acceptable short headings', () => {
    expect(isVague('Overview')).toBe(false);
    expect(isVague('Introduction')).toBe(false);
    expect(isVague('Summary')).toBe(false);
  });

  it('returns false for empty (that is the degenerate check’s job)', () => {
    expect(isVague('')).toBe(false);
    expect(isVague('   ')).toBe(false);
  });
});

describe('descriptiveTextVeto', () => {
  const context = '<section>…pricing tiers…</section>';

  it('does not veto a descriptive rewrite', () => {
    expect(descriptiveTextVeto({ descriptiveText: 'Pricing plans', context }))
      .toEqual({ vetoed: false, reason: null });
  });

  it('vetoes a still-vague rewrite (low-signal)', () => {
    expect(descriptiveTextVeto({ descriptiveText: 'Section', context }))
      .toEqual({ vetoed: true, reason: 'low-signal' });
  });

  it('vetoes when there is no context to work from (empty-context)', () => {
    expect(descriptiveTextVeto({ descriptiveText: 'Pricing plans', context: '  ' }))
      .toEqual({ vetoed: true, reason: 'empty-context' });
  });

  it('vetoes degenerate output (a refusal / echoed markup)', () => {
    expect(descriptiveTextVeto({ descriptiveText: 'I cannot determine this', context }).vetoed).toBe(true);
    expect(descriptiveTextVeto({ descriptiveText: '<h2>Section</h2>', context }).vetoed).toBe(true);
  });

  it('exposes the criterion id', () => {
    expect(DESCRIPTIVE_TEXT_CRITERION).toBe('2.4.6');
  });
});
