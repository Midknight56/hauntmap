import { realpath } from "node:fs/promises";
import process from "node:process";
import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { errorText } from "./errors";
import type { ToolResult } from "./errors";
import { auditPublicEntryTool, createContext } from "./tools";
import type { ToolContext } from "./tools";

// The MCP server `public-entry-audit` over stdio: one tool, audit_public_entry, on the same analysis as
// the server `hauntmap`. stdout belongs to the transport; every diagnostic goes to stderr with the prefix
// `hauntmap-mcp: `.

const VERSION = "1.0.0";
const NAME = "audit_public_entry";

const TOOL = {
  name: NAME,
  description:
    "List the imports from outside a folder that reach into it. The folder is the parent of the entry file. An import of the entry file itself goes in viaEntry, an import of any other file in the folder goes in bypasses.",
  inputSchema: {
    type: "object",
    required: ["root", "entry"],
    properties: {
      root: { type: "string", description: "Directory relative to the workspace root, e.g. src. It must contain the callers as well as the entry file." },
      entry: { type: "string", description: "The public entry file, relative to root, e.g. config/index.ts" },
    },
    additionalProperties: false,
  },
};

async function callAudit(ctx: ToolContext, name: string, args: unknown): Promise<{ content: { type: "text"; text: string }[]; structuredContent?: Record<string, unknown>; isError?: true }> {
  if (name !== NAME) return { content: [{ type: "text", text: errorText({ code: "invalid-arguments", message: `Unknown tool "${name}".` }) }], isError: true };
  let result: ToolResult<unknown>;
  try {
    result = await auditPublicEntryTool(ctx, args);
  } catch (thrown) {
    ctx.log(`${name} threw: ${thrown instanceof Error ? thrown.message : String(thrown)}`);
    result = { ok: false, error: { code: "analysis-failed", message: `Tool "${name}" failed.` } };
  }
  if (!result.ok) return { content: [{ type: "text", text: errorText(result.error) }], isError: true };
  return { content: [{ type: "text", text: JSON.stringify(result.value) }], structuredContent: result.value as unknown as Record<string, unknown> };
}

async function main(): Promise<void> {
  const ctx = createContext(await realpath(process.cwd()));
  const server = new Server({ name: "public-entry-audit", version: VERSION }, { capabilities: { tools: {} } });
  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: [TOOL] }));
  server.setRequestHandler(CallToolRequestSchema, async (request) => callAudit(ctx, request.params.name, request.params.arguments));

  const stop = (): void => {
    void server.close().finally(() => process.exit(0));
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
  process.on("unhandledRejection", (reason) => {
    process.stderr.write(`hauntmap-mcp: ${reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason)}\n`);
    process.exit(1);
  });
  await server.connect(new StdioServerTransport());
}

main().catch((thrown: unknown) => {
  process.stderr.write(`hauntmap-mcp: ${thrown instanceof Error ? `${thrown.name}: ${thrown.message}` : String(thrown)}\n`);
  process.exit(1);
});