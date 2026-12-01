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
  status: z
    .enum(['queued', 'approved', 'rejected'])
    .optional()
    .describe('Filter by decision status (default: queued).'),
};

export function registerListApprovals(server: McpServer, deps: ServerDeps): void {
  server.registerTool(
    'list_approval_queue',
    {
      title: 'Read the semantic-proposal approval queue',
      description:
        'Read-only view of the human approval queue (gated semantic proposals) for an installation. Requires A11Y_API_URL and A11Y_API_TOKEN. Never approves, decides, or signs.',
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
        const queue = await deps.makeClient(cfg).listApprovals(installationId, args.status ?? 'queued');
        return textResult(JSON.stringify(queue, null, 2));
      } catch (err) {
        return errorResult(err instanceof Error ? err.message : String(err));
      }
    },
  );
}
