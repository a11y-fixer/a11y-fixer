import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServerDeps } from '../deps.js';
import { scanFile } from '../scan.js';
import { formatViolations } from '../format.js';
import { textResult, errorResult, describeScanError } from './util.js';
import { isHtmlFile } from '../scan.js';

const inputSchema = {
  file: z.string().describe('Path to a single file to scan for accessibility violations.'),
};

export function registerScanFile(server: McpServer, deps: ServerDeps): void {
  server.registerTool(
    'scan_file',
    {
      title: 'Scan a single file for accessibility violations',
      description:
        'Scan one file (JSX/TSX via ESLint, or a static .html/.htm file via axe) for WCAG violations. Returns only violations located in that file. Read-only.',
      inputSchema,
    },
    async (args) => {
      try {
        const violations = await scanFile(deps.scanSource, args.file);
        return textResult(formatViolations(violations));
      } catch (err) {
        return errorResult(describeScanError(err, isHtmlFile(args.file) ? 'html' : 'jsx'));
      }
    },
  );
}
