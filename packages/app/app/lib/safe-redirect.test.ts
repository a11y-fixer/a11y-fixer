// protects=the post-login open-redirect guard; fails_when=an absolute URL,
// protocol-relative "//host", backslash host, or non-rooted value is allowed to
// pass through as a redirect target; why_new=safeRedirectPath is new on this
// branch (the login/callback redirect-threading for #101).
import { describe, expect, it } from 'vitest';
import { safeRedirectPath } from './safe-redirect.js';

describe('safeRedirectPath', () => {
  it('passes a same-site rooted path through, preserving the query', () => {
    expect(safeRedirectPath('/dashboard/7/approvals')).toBe('/dashboard/7/approvals');
    expect(safeRedirectPath('/dashboard?scan=3')).toBe('/dashboard?scan=3');
  });

  it('falls back when empty or missing', () => {
    expect(safeRedirectPath(null)).toBe('/dashboard');
    expect(safeRedirectPath(undefined)).toBe('/dashboard');
    expect(safeRedirectPath('')).toBe('/dashboard');
    expect(safeRedirectPath('', '/home')).toBe('/home');
  });

  it('rejects absolute and protocol-relative URLs (open-redirect defense)', () => {
    expect(safeRedirectPath('https://evil.example.com')).toBe('/dashboard');
    expect(safeRedirectPath('//evil.example.com')).toBe('/dashboard');
    expect(safeRedirectPath('http:/evil.example.com')).toBe('/dashboard');
    expect(safeRedirectPath('/\\evil.example.com')).toBe('/dashboard');
    expect(safeRedirectPath('javascript:alert(1)')).toBe('/dashboard');
  });

  it('rejects non-rooted paths and control characters', () => {
    expect(safeRedirectPath('dashboard')).toBe('/dashboard');
    expect(safeRedirectPath('/dash\u0000board')).toBe('/dashboard');
  });
});
