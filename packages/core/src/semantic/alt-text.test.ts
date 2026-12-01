import { describe, it, expect } from 'vitest';
import {
  altTextVeto,
  gatedConfidence,
  SEMANTIC_MAX_CONFIDENCE,
} from './alt-text.js';

const GOOD_CONTEXT = '<section class="hero"><h1>Spring sale</h1><img src="model.jpg"></section>';

describe('altTextVeto — the deterministic veto floor', () => {
  it('does not veto a descriptive alt with real context', () => {
    expect(
      altTextVeto({
        altText: 'A smiling model wearing the spring collection jacket',
        context: GOOD_CONTEXT,
        filename: 'model.jpg',
      }),
    ).toEqual({ vetoed: false, reason: null });
  });

  it('vetoes when the model had no surrounding context', () => {
    expect(altTextVeto({ altText: 'A jacket', context: '   ', filename: 'a.png' })).toEqual({
      vetoed: true,
      reason: 'empty-context',
    });
  });

  it('vetoes degenerate output (empty, overlong, braces, refusal)', () => {
    for (const altText of [
      '',
      '   ',
      'x'.repeat(260),
      'Toggle {label} state',
      "I'm sorry, I cannot determine the image content",
      'I need more context to describe this',
    ]) {
      expect(altTextVeto({ altText, context: GOOD_CONTEXT, filename: 'a.png' }).reason).toBe(
        'degenerate-output',
      );
    }
  });

  it('vetoes an alt derivable only from the filename', () => {
    expect(
      altTextVeto({ altText: 'hero image', context: GOOD_CONTEXT, filename: 'img/hero-image.png' }),
    ).toEqual({ vetoed: true, reason: 'filename-only' });
  });

  it('does NOT veto an alt that adds a word beyond the filename', () => {
    expect(
      altTextVeto({
        altText: 'hero image of a mountain',
        context: GOOD_CONTEXT,
        filename: 'hero-image.png',
      }).vetoed,
    ).toBe(false);
  });

  it('vetoes extra degenerate tells (hedge, echoed markup, pasted URL)', () => {
    for (const altText of [
      "I don't have enough information",
      'Unfortunately this image is not clear',
      'Insufficient context',
      // new alternatives #105 added, each phrased to isolate it from the pre-existing
      // tells (e.g. "Can't tell" without a leading "I" that the old `i can'?t` caught).
      'Placeholder image for now',
      "Can't tell what this shows",
      'Describes the image',
      '<img src="model.jpg" alt="">',
      'See https://example.com/model.jpg',
      'photo at www.example.com',
    ]) {
      expect(altTextVeto({ altText, context: GOOD_CONTEXT, filename: 'a.png' }).reason).toBe(
        'degenerate-output',
      );
    }
  });

  it('vetoes low-signal placeholder-only alt text', () => {
    for (const altText of [
      'image',
      'An image',
      'a photo',
      'logo',
      'icon',
      'the screenshot',
      // a bare numeral is not real content, so placeholder + digit is still low-signal
      'Image 1',
      'logo 2',
    ]) {
      expect(altTextVeto({ altText, context: GOOD_CONTEXT, filename: 'a.png' }).reason).toBe(
        'low-signal',
      );
    }
  });

  it('does NOT veto a generic word paired with real description', () => {
    expect(
      altTextVeto({
        altText: 'Photo of a red bicycle leaning on a brick wall',
        context: GOOD_CONTEXT,
        filename: 'a.png',
      }).vetoed,
    ).toBe(false);
  });

  it('does NOT veto a real description that opens with "the image shows"', () => {
    // The veto floor targets refusals/meta, not usable descriptions that happen to
    // start this way (recall guard — see review finding).
    expect(
      altTextVeto({
        altText: 'The image shows a bar chart of Q3 revenue by region',
        context: GOOD_CONTEXT,
        filename: 'a.png',
      }).vetoed,
    ).toBe(false);
  });

  it('handles adversarial input without catastrophic backtracking', () => {
    const start = Date.now();
    for (const altText of ['"'.repeat(5000), '!'.repeat(5000), 'ab'.repeat(5000)]) {
      altTextVeto({ altText, context: GOOD_CONTEXT, filename: 'a.png' });
    }
    expect(Date.now() - start).toBeLessThan(1000);
  });
});

describe('gatedConfidence — one-way clamp', () => {
  it('forces a vetoed proposal to 0', () => {
    expect(gatedConfidence(0.95, { vetoed: true, reason: 'filename-only' })).toBe(0);
  });

  it('caps an un-vetoed proposal strictly below the warranty floor', () => {
    expect(gatedConfidence(1, { vetoed: false, reason: null })).toBe(SEMANTIC_MAX_CONFIDENCE);
    expect(gatedConfidence(0.7, { vetoed: false, reason: null })).toBe(0.7);
  });

  it('maps negative / NaN self-confidence to 0', () => {
    expect(gatedConfidence(-1, { vetoed: false, reason: null })).toBe(0);
    expect(gatedConfidence(Number.NaN, { vetoed: false, reason: null })).toBe(0);
  });
});
