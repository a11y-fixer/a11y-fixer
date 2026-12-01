import { describe, it, expect } from 'vitest';
import { linkNameVeto, LINK_PURPOSE_CRITERION } from './link-purpose.js';
import { gatedConfidence, SEMANTIC_MAX_CONFIDENCE } from './shared.js';

const CTX = '<nav><a href="/pricing">read more</a> about our Enterprise plans</nav>';

describe('linkNameVeto — the deterministic floor', () => {
  it('does not veto a descriptive link text with sufficient context', () => {
    const v = linkNameVeto({ linkText: 'See Enterprise pricing plans', context: CTX, href: '/pricing' });
    expect(v).toEqual({ vetoed: false, reason: null });
  });

  it('vetoes empty context (nothing to derive purpose from)', () => {
    expect(linkNameVeto({ linkText: 'See pricing', context: '   ', href: '/pricing' })).toEqual({
      vetoed: true,
      reason: 'empty-context',
    });
  });

  it('vetoes degenerate output (refusal / echoed markup / url / overlong)', () => {
    const reason = 'degenerate-output';
    expect(linkNameVeto({ linkText: "I'm sorry, I can't tell", context: CTX, href: null }).reason).toBe(reason);
    expect(linkNameVeto({ linkText: '<a href="/x">x</a>', context: CTX, href: null }).reason).toBe(reason);
    expect(linkNameVeto({ linkText: 'https://example.com/pricing', context: CTX, href: null }).reason).toBe(reason);
    expect(linkNameVeto({ linkText: 'x'.repeat(200), context: CTX, href: null }).reason).toBe(reason);
    expect(linkNameVeto({ linkText: '   ', context: CTX, href: null }).reason).toBe(reason);
  });

  it('vetoes still-generic link text (low-signal)', () => {
    for (const t of ['read more', 'click here', 'learn more', 'more', 'this page']) {
      expect(linkNameVeto({ linkText: t, context: CTX, href: null }).reason).toBe('low-signal');
    }
  });

  it('vetoes text derived only from the href slug (href-only)', () => {
    expect(linkNameVeto({ linkText: 'pricing', context: CTX, href: '/pricing' }).reason).toBe('href-only');
    expect(linkNameVeto({ linkText: 'Pricing', context: CTX, href: '/products/pricing?ref=nav' }).reason).toBe(
      'href-only',
    );
    // A word the slug did not give → not href-only.
    expect(linkNameVeto({ linkText: 'Enterprise pricing', context: CTX, href: '/pricing' }).vetoed).toBe(false);
  });

  it('gates a vetoed proposal to 0 and clamps an admitted one below the warranty floor', () => {
    const vetoed = linkNameVeto({ linkText: 'read more', context: CTX, href: null });
    expect(gatedConfidence(0.95, vetoed)).toBe(0);
    const ok = linkNameVeto({ linkText: 'See Enterprise pricing plans', context: CTX, href: '/pricing' });
    expect(gatedConfidence(1, ok)).toBe(SEMANTIC_MAX_CONFIDENCE);
    expect(gatedConfidence(0.8, ok)).toBeCloseTo(0.8);
  });

  it('exposes the criterion constant', () => {
    expect(LINK_PURPOSE_CRITERION).toBe('2.4.4');
  });
});
