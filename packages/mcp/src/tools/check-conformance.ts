import { z } from 'zod';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ServerDeps } from '../deps.js';
import { textResult, errorResult } from './util.js';

const inputSchema = {
  installationId: z
    .number()
    .int()
    .optional()
    .describe('Installation id to read; defaults to A11Y_INSTALLATION_ID.'),
};

export function registerCheckConformance(server: McpServer, deps: ServerDeps): void {
  server.registerTool(
    'check_conformance_status',
    {
      title: 'Read the signed-ledger conformance status',
      description:
        'Read-only view of the signed conformance ledger for an installation (per-subject, per-criterion state). Requires A11Y_API_URL and A11Y_API_TOKEN. Never signs or modifies state.',
      inputSchema,
    },
    async (args) => {
      const cfg = deps.resolveBackend();
      if (!cfg) {
        return errorResult(
          'Backend is not configured. Set A11Y_API_URL and A11Y_API_TOKEN (mint a token in the dashboard).',
        );
      }
      const installationId = deps.resolveInstallationId(args.installationId);
      if (installationId === null) {
        return errorResult(
          'No installation id. Pass `installationId` or set A11Y_INSTALLATION_ID.',
        );
      }
      try {
        const status = await deps.makeClient(cfg).conformanceStatus(installationId);
        return textResult(JSON.stringify(status, null, 2));
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );
}
