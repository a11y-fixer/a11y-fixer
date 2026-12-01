// A minimal stand-in for McpServer that captures each registered tool's config
// and handler, so tests can invoke a handler directly without a transport.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

type Handler = (args: Record<string, unknown>) => Promise<{
  content: { type: string; text: string }[];
  isError?: boolean;
}>;

export interface CapturedTool {
  name: string;
  config: { title?: string; description?: string; inputSchema?: Record<string, unknown> };
  handler: Handler;
}

export class CapturingServer {
  readonly tools = new Map<string, CapturedTool>();

  registerTool(name: string, config: CapturedTool['config'], handler: Handler): void {
    this.tools.set(name, { name, config, handler });
  }

  /** Invoke a captured tool handler and return its text content joined. */
  async call(name: string, args: Record<string, unknown> = {}): Promise<{ text: string; isError: boolean }> {
    const tool = this.tools.get(name);
    if (!tool) throw new Error(`tool ${name} not registered`);
    const res = await tool.handler(args);
    return {
      text: res.content.map((c) => c.text).join('\n'),
      isError: res.isError ?? false,
    };
  }

  /** Cast to the McpServer shape the register functions expect. */
  asMcpServer(): McpServer {
    return this as unknown as McpServer;
  }
}
