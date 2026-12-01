// Shared scan helpers wrapping the core `scanSource`, reused by scan_file,
// scan_repo, and propose_alt_text. Kept separate so the scanning logic (path
// resolution, mode dispatch, single-file filtering) is tested once.
import path from 'node:path';
import type { A11yViolation, scanSource as ScanSource } from '@a11y-fixer/core';

export type ScanMode = 'jsx' | 'html' | 'url';

const HTML_EXT = /\.(html?|htm)$/i;

/** Is this path a static HTML file (scanned via the axe HTML runner)? */
export function isHtmlFile(filePath: string): boolean {
  return HTML_EXT.test(filePath);
}

/**
 * Translate a user-facing mode into `scanSource` options. The default `jsx` mode
 * is ESLint-only (no browser); `html`/`url` pull in puppeteer and are opt-in.
 */
function optionsForMode(mode: ScanMode, url?: string): { url?: string; html?: boolean } {
  if (mode === 'url') return { url };
  if (mode === 'html') return { html: true };
  return {};
}

/** Scan a directory. `url` is required when `mode === 'url'`. */
export async function scanRepo(
  scan: typeof ScanSource,
  dir: string,
  mode: ScanMode,
  url?: string,
): Promise<A11yViolation[]> {
  return scan(path.resolve(dir), optionsForMode(mode, url));
}

/**
 * Scan a single file by scanning its parent directory and filtering results to
 * that file. This reuses the fully-tested runner selection + source-location
 * stamping in `scanSource` (the ESLint/HTML runners are directory-oriented).
 */
export async function scanFile(
  scan: typeof ScanSource,
  filePath: string,
): Promise<A11yViolation[]> {
  const abs = path.resolve(filePath);
  const all = await scan(path.dirname(abs), { html: isHtmlFile(abs) });
  return all
    .map((v) => ({
      ...v,
      nodes: v.nodes.filter((n) => n.sourceFile && path.resolve(n.sourceFile) === abs),
    }))
    .filter((v) => v.nodes.length > 0);
}
