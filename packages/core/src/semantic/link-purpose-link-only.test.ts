import { describe, it, expect } from 'vitest';
import {
  linkPurposeLinkOnlyVeto,
  LINK_PURPOSE_LINK_ONLY_CRITERION,
} from './link-purpose-link-only.js';
import { gatedConfidence, SEMANTIC_MAX_CONFIDENCE } from './shared.js';

const CTX = '<nav><a href="/pricing">read more</a> about our Enterprise plans</nav>';

describe('linkPurposeLinkOnlyVeto — the deterministic floor (2.4.9)', () => {
  it('does not veto link text that is self-describing on its own', () => {
    const v = linkPurposeLinkOnlyVeto({
      linkText: 'See Enterprise pricing plans',
      context: CTX,
      href: '/pricing',
    });
    expect(v).toEqual({ vetoed: false, reason: null });
  });

  it('does NOT veto an empty context (purpose is judged on the text alone)', () => {
    // The distinguishing difference from 2.4.4: empty context is not a veto here.
    const v = linkPurposeLinkOnlyVeto({
      linkText: 'Download the 2026 annual report',
      context: '   ',
      href: null,
    });
    expect(v).toEqual({ vetoed: false, reason: null });
  });

  it('still vetoes low-signal text even with empty context', () => {
    // Self-describing failure is independent of context: generic text says nothing
    // on its own regardless of what surrounds it.
    expect(linkPurposeLinkOnlyVeto({ linkText: 'read more', context: '', href: null }).reason).toBe(
      'low-signal',
    );
  });

  it('vetoes degenerate output (refusal / echoed markup / url / overlong)', () => {
    const reason = 'degenerate-output';
    expect(linkPurposeLinkOnlyVeto({ linkText: "I'm sorry, I can't tell", context: CTX, href: null }).reason).toBe(reason);
    expect(linkPurposeLinkOnlyVeto({ linkText: '<a href="/x">x</a>', context: CTX, href: null }).reason).toBe(reason);
    expect(linkPurposeLinkOnlyVeto({ linkText: 'https://example.com/pricing', context: CTX, href: null }).reason).toBe(reason);
    expect(linkPurposeLinkOnlyVeto({ linkText: 'x'.repeat(200), context: CTX, href: null }).reason).toBe(reason);
    expect(linkPurposeLinkOnlyVeto({ linkText: '   ', context: CTX, href: null }).reason).toBe(reason);
  });

  it('vetoes still-generic link text (low-signal)', () => {
    for (const t of ['read more', 'click here', 'learn more', 'more', 'this page']) {
      expect(linkPurposeLinkOnlyVeto({ linkText: t, context: CTX, href: null }).reason).toBe('low-signal');
    }
  });

  it('vetoes text derived only from the href slug (href-only)', () => {
    expect(linkPurposeLinkOnlyVeto({ linkText: 'pricing', context: CTX, href: '/pricing' }).reason).toBe('href-only');
    expect(
      linkPurposeLinkOnlyVeto({ linkText: 'Pricing', context: CTX, href: '/products/pricing?ref=nav' }).reason,
    ).toBe('href-only');
    // A word the slug did not give → not href-only.
    expect(
      linkPurposeLinkOnlyVeto({ linkText: 'Enterprise pricing', context: CTX, href: '/pricing' }).vetoed,
    ).toBe(false);
  });

  it('gates confidence to 0 when vetoed and clamps below the warranty floor otherwise', () => {
    const vetoed = linkPurposeLinkOnlyVeto({ linkText: 'read more', context: '', href: null });
    expect(gatedConfidence(0.95, vetoed)).toBe(0);
    const ok = linkPurposeLinkOnlyVeto({ linkText: 'See Enterprise pricing', context: '', href: null });
    expect(gatedConfidence(1, ok)).toBe(SEMANTIC_MAX_CONFIDENCE);
    expect(gatedConfidence(0.7, ok)).toBe(0.7);
  });

  it('exposes the criterion constant', () => {
    expect(LINK_PURPOSE_LINK_ONLY_CRITERION).toBe('2.4.9');
  });
});
