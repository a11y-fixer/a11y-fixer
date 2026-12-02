import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { A11yViolation } from '../detector/index.js';
import type { FixResult } from '../fixer/index.js';
import { detectPdf } from './detect.js';
import { PdfEditSession } from './remediate/edit-session.js';
import { PdfRemediatorRegistry } from './remediate/remediator.js';
import { buildCorePdfRegistry } from './remediate/defaults.js';

/**
 * Scan a single PDF file for accessibility violations. Sibling to `scanSource`
 * (which is text-rootDir oriented) — PDFs are binary and scanned one file at a
 * time, so they get their own entry point rather than overloading that one.
 */
export async function scanPdf(filePath: string): Promise<A11yViolation[]> {
  const bytes = await readFile(filePath);
  return detectPdf(new Uint8Array(bytes));
}

export interface RemediatePdfOptions {
  /** Where to write the remediated PDF. Defaults to overwriting the input. */
  outputPath?: string;
  /** BCP-47 language to stamp as `/Lang` (enables the 3.1.1 remediator). */
  lang?: string;
  /**
   * Remediator registry to apply. Defaults to the deterministic core registry;
   * callers (e.g. the AI package) pass an augmented registry to add AI
   * remediators for figure alt text (1.1.1) and link purpose (2.4.4).
   */
  registry?: PdfRemediatorRegistry;
}

export interface RemediatePdfResult {
  violations: A11yViolation[];
  fixes: FixResult[];
  /** Absolute path the remediated PDF was written to, or null if nothing written. */
  outputPath: string | null;
  /** Set when remediation was skipped because the PDF is digitally signed. */
  skippedReason?: 'signed';
}

/**
 * Detect, then mechanically remediate a PDF, writing the result. Refuses to
 * touch a digitally signed PDF (pdf-lib's full-rewrite save would invalidate
 * the signature) — the violations are still returned so the caller can report
 * them. Only applied fixes that actually change the document cause a write.
 */
export async function remediatePdf(
  inputPath: string,
  options: RemediatePdfOptions = {},
): Promise<RemediatePdfResult> {
  const bytes = new Uint8Array(await readFile(inputPath));
  const violations = await detectPdf(bytes);

  const session = await PdfEditSession.load(bytes, {
    sourceName: path.basename(inputPath),
    lang: options.lang,
  });

  if (session.hasSignature()) {
    return { violations, fixes: [], outputPath: null, skippedReason: 'signed' };
  }

  const registry = options.registry ?? buildCorePdfRegistry();
  const fixes = await registry.applyAll(violations, session);

  if (!fixes.some(f => f.applied)) {
    return { violations, fixes, outputPath: null };
  }

  const outputPath = path.resolve(options.outputPath ?? inputPath);
  await writeFile(outputPath, await session.serialize());
  return { violations, fixes, outputPath };
}
