// Small helpers for building MCP CallToolResult payloads and classifying scan
// errors (notably the optional-puppeteer case).
import type { ScanMode } from '../scan.js';

interface ToolResult {
  content: { type: 'text'; text: string }[];
  isError?: boolean;
  // The MCP SDK's CallToolResult carries an open index signature.
  [x: string]: unknown;
}

export function textResult(text: string): ToolResult {
  return { content: [{ type: 'text', text }] };
}

export function errorResult(text: string): ToolResult {
  return { content: [{ type: 'text', text }], isError: true };
}

/**
 * The `html`/`url` scan paths require the optional `puppeteer` /
 * `@axe-core/puppeteer` peer deps. When they are absent the dynamic import
 * throws `ERR_MODULE_NOT_FOUND`; turn that into actionable guidance rather than
 * a raw stack.
 */
export function describeScanError(err: unknown, mode: ScanMode): string {
  const message = err instanceof Error ? err.message : String(err);
  const missingModule =
    (err as { code?: string } | null)?.code === 'ERR_MODULE_NOT_FOUND' ||
    /cannot find (module|package)|puppeteer/i.test(message);
  if (missingModule && mode !== 'jsx') {
    return (
      `The '${mode}' scan path requires puppeteer, which is not installed. ` +
      "Install it (npm i puppeteer @axe-core/puppeteer) or use the default 'jsx' mode for static JSX/TSX. " +
      `Underlying error: ${message}`
    );
  }
  return `Scan failed: ${message}`;
}
