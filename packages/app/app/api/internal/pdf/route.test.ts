// Tests for the internal PDF function — the single function that carries the
// headless browser. Covers the secret gate (unset -> 501, mismatch -> 404),
// body validation (400), the success path (200 application/pdf) and the
// PdfUnavailableError -> 501 fallback.
//
// Value: protects=the internal-only access gate (no secret => 501, wrong secret
// => 404 with no oracle), the html-body allow-list, and the clean 501 when the
// browser cannot launch; fails_when=the secret check is removed or inverted, a
// non-string body is rendered, or the PdfUnavailableError catch is dropped;
// seam=env + pdf.js mocked (real Chromium cannot run in CI).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { internalPdfSecret, htmlToPdf, PdfUnavailableError } = vi.hoisted(() => {
  // Defined inside the hoisted block so the vi.mock factory below (also hoisted)
  // can reference it — a plain top-level class would not be initialised yet.
  class PdfUnavailableError extends Error {
    constructor(cause: string) {
      super(cause);
      this.name = 'PdfUnavailableError';
    }
  }
  return { internalPdfSecret: vi.fn(), htmlToPdf: vi.fn(), PdfUnavailableError };
});

vi.mock('../../../lib/env.js', () => ({ env: { internalPdfSecret } }));
vi.mock('../../../../src/conformance/documents/pdf.js', () => ({ htmlToPdf, PdfUnavailableError }));

import { POST } from './route.js';

const SECRET = 's3cr3t-value';

function post(body: unknown, secret: string | null = SECRET): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (secret !== null) headers['x-internal-pdf-secret'] = secret;
  return new Request('https://app.example.com/api/internal/pdf', {
    method: 'POST',
    headers,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/internal/pdf', () => {
  beforeEach(() => {
    internalPdfSecret.mockReturnValue(SECRET);
    htmlToPdf.mockResolvedValue(Buffer.from('%PDF-bytes'));
  });
  afterEach(() => vi.clearAllMocks());

  it('returns 501 when the secret is not configured, without rendering', async () => {
    internalPdfSecret.mockReturnValue(undefined);
    const res = await POST(post({ html: '<p>x</p>' }));
    expect(res.status).toBe(501);
    expect(htmlToPdf).not.toHaveBeenCalled();
  });

  it('returns 404 (no oracle) when the secret is missing or wrong', async () => {
    expect((await POST(post({ html: '<p>x</p>' }, null))).status).toBe(404);
    expect((await POST(post({ html: '<p>x</p>' }, 'wrong'))).status).toBe(404);
    expect(htmlToPdf).not.toHaveBeenCalled();
  });

  it('returns 400 for a non-string or empty html body', async () => {
    expect((await POST(post({ html: 123 }))).status).toBe(400);
    expect((await POST(post({ html: '' }))).status).toBe(400);
    expect((await POST(post('not json'))).status).toBe(400);
    expect(htmlToPdf).not.toHaveBeenCalled();
  });

  it('renders a 200 application/pdf on a valid, authorised request', async () => {
    const res = await POST(post({ html: '<!doctype html><title>x</title>' }));
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(Buffer.from(await res.arrayBuffer()).toString()).toBe('%PDF-bytes');
    expect(htmlToPdf).toHaveBeenCalledWith('<!doctype html><title>x</title>');
  });

  it('returns 501 (not a crash) when the browser is unavailable', async () => {
    htmlToPdf.mockRejectedValue(new PdfUnavailableError('no Chromium'));
    const res = await POST(post({ html: '<p>x</p>' }));
    expect(res.status).toBe(501);
  });
});
