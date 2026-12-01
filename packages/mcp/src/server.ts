import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { defaultDeps, type ServerDeps } from './deps.js';
import { registerScanFile } from './tools/scan-file.js';
import { registerScanRepo } from './tools/scan-repo.js';
import { registerProposeAltText } from './tools/propose-alt-text.js';
import { registerCheckConformance } from './tools/check-conformance.js';
import { registerListApprovals } from './tools/list-approvals.js';

export const SERVER_NAME = 'a11y-fixer';
export const SERVER_VERSION = '0.1.0';

/**
 * Build the MCP server with all five read-and-suggest tools registered. Deps are
 * injectable so tests can stub the scanner, AI loader, and backend client.
 *
 * The tool set is read/suggest ONLY: scan, propose, and read state. There is no
 * sign/warrant/approve tool and no path to the backend's signing route — that is
 * the hard boundary (issue #106).
 */
export function createServer(deps: ServerDeps = defaultDeps()): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  registerScanFile(server, deps);
  registerScanRepo(server, deps);
  registerProposeAltText(server, deps);
  registerCheckConformance(server, deps);
  registerListApprovals(server, deps);
  return server;
}
