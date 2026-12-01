#!/usr/bin/env node
// a11y-fixer MCP server (stdio). Exposes read-and-suggest tools to coding agents.
// stdout carries the JSON-RPC stream, so all diagnostics go to stderr.
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

async function main(): Promise<void> {
  const server = createServer();
  await server.connect(new StdioServerTransport());
  console.error('a11y-fixer MCP server running on stdio.');
}

main().catch((err) => {
  console.error('Fatal error starting a11y-fixer MCP server:', err);
  process.exit(1);
});
