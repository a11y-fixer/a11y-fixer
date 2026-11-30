// Client for the internal PDF-rendering service (app/api/internal/pdf).
//
// Isolating the HTTP call here — rather than importing src/conformance/documents/
// pdf.ts directly — keeps the heavy headless-browser deps (@sparticuz/chromium +
// puppeteer-core) out of every caller's serverless function bundle. Only the
// internal PDF route traces those deps, so they weigh on ONE function instead of
// each route that can emit a PDF. That is what keeps per-deployment Vercel
// function storage down.
import 'server-only';
import { env } from './env.js';

/** Thrown when the PDF service reports no headless browser is available (501). */
export class PdfUnavailableError extends Error {
  constructor(cause: string) {
    super(`PDF rendering is unavailable: ${cause}`);
    this.name = 'PdfUnavailableError';
  }
}

/**
 * Render self-contained HTML to a PDF via the internal PDF function — the single
 * serverless function that carries the headless browser. Throws
 * PdfUnavailableError on a 501 (no browser, or the internal secret is not
 * configured) so callers can return a clean 501, exactly as the prior in-process
 * `htmlToPdf` path did.
 */
export async function renderPdfViaService(html: string): Promise<Buffer> {
  const secret = env.internalPdfSecret();
  if (!secret) throw new PdfUnavailableError('internal PDF secret is not configured');

  const res = await fetch(new URL('/api/internal/pdf', env.appBaseUrl()), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-internal-pdf-secret': secret },
    body: JSON.stringify({ html }),
    // A render must never be served from cache; the calling route sets its own
    // response caching on the bytes it returns.
    cache: 'no-store',
  });

  if (res.status === 501) throw new PdfUnavailableError('no headless browser available');
  if (!res.ok) throw new Error(`internal PDF service failed: ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}
