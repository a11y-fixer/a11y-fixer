import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServerDeps } from '../deps.js';
import { scanRepo, type ScanMode } from '../scan.js';
import { formatViolations } from '../format.js';
import { textResult, errorResult, describeScanError } from './util.js';

const inputSchema = {
  dir: z.string().describe('Directory to scan for accessibility violations.'),
  mode: z
    .enum(['jsx', 'html', 'url'])
    .optional()
    .describe(
      "Scan path. 'jsx' (default): static JSX/TSX via ESLint, no browser. 'html': static .html files via axe (requires puppeteer). 'url': live page via axe (requires puppeteer, needs `url`).",
    ),
  url: z.string().optional().describe("Live URL to scan when mode is 'url'."),
};

export function registerScanRepo(server: McpServer, deps: ServerDeps): void {
  server.registerTool(
    'scan_repo',
    {
      title: 'Scan a repository/directory for accessibility violations',
      description:
        'Scan a directory for WCAG accessibility violations. Returns the violation types and their source locations. Read-only.',
      inputSchema,
    },
    async (args) => {
      const mode = (args.mode ?? 'jsx') as ScanMode;
      if (mode === 'url' && !args.url) {
        return errorResult("mode 'url' requires a `url` argument.");
      }
      try {
        const violations = await scanRepo(deps.scanSource, args.dir, mode, args.url);
        return textResult(formatViolations(violations));
      } catch (err) {
        return errorResult(describeScanError(err, mode));
      }
    },
  );
}
