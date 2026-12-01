// The ONE serverless function that carries the headless browser. Every PDF in
// the app is rendered here: callers (the authed document route and the public
// statement permalink) POST self-contained HTML via app/lib/pdf-client and get
// PDF bytes back. Centralising the browser means @sparticuz/chromium +
// puppeteer-core are traced into this function alone, not into each caller —
// which keeps per-deployment Vercel function storage down.
//
// Access: internal-only. A shared secret (INTERNAL_PDF_SECRET) must match,
// compared in constant time. The endpoint renders arbitrary caller-supplied
// HTML, so the secret is the gate; an unset secret or a mismatch is refused.
import { timingSafeEqual } from 'node:crypto';
import { NextResponse } from 'next/server';
import { env } from '../../../lib/env.js';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** Constant-time compare of the provided header against the configured secret. */
function secretMatches(provided: string | null): boolean {
  const expected = env.internalPdfSecret();
  if (!expected || !provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  // timingSafeEqual requires equal lengths; a length diff is itself a mismatch.
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(req: Request): Promise<Response> {
  // Unset secret => the service is not configured in this environment. Report a
  // 501 so callers surface the same "PDF unavailable" path as a missing browser,
  // rather than a hard failure — HTML/DOCX downloads keep working either way.
  if (!env.internalPdfSecret()) {
    return new NextResponse('PDF rendering is not configured.', { status: 501 });
  }
  if (!secretMatches(req.headers.get('x-internal-pdf-secret'))) {
    return new NextResponse('Not found', { status: 404 });
  }

  let html: unknown;
  try {
    ({ html } = (await req.json()) as { html?: unknown });
  } catch {
    return new NextResponse('Bad request', { status: 400 });
  }
  if (typeof html !== 'string' || html.length === 0) {
    return new NextResponse('Bad request', { status: 400 });
  }

  // Heavy browser deps loaded lazily (serverExternalPackages); a missing browser
  // becomes a clean 501 rather than a crashed route.
  const { htmlToPdf, PdfUnavailableError } = await import(
    '../../../../src/conformance/documents/pdf.js'
  );
  try {
    const body = await htmlToPdf(html);
    return new NextResponse(new Uint8Array(body), {
      status: 200,
      headers: { 'content-type': 'application/pdf' },
    });
  } catch (err) {
    if (err instanceof PdfUnavailableError) {
      return new NextResponse('PDF rendering is unavailable in this environment.', { status: 501 });
    }
    throw err;
  }
}
