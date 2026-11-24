import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import process from "node:process";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { auditPublicEntryTool, createContext } from "../../packages/hauntmap-mcp/src/tools";
import { expectedManor, REPO, repoTemp } from "./appPath";
import { materialize } from "./materialize";
import type { TreeManifest } from "./materialize";
import { RpcProcess } from "./rpc";

// The power public-entry-audit: its package files, its server (dist/public-entry-audit.js) and its
// one tool audit_public_entry. Expected rows are written by hand from the source files of the
// manor (public/demo/manor/before/expected.json) and of tests/kiro/fixtures/public-entry.json,
// never produced by the code under test. No Kiro session is started.

const POWER = join(REPO, "power", "public-entry-audit");
const SERVER = join(REPO, "packages", "hauntmap-mcp", "dist", "public-entry-audit.js");
const NO_DASH = /\s[\u2013\u2014-]\s|[\u2013\u2014]/;
const FORBIDDEN = /credit|prize|contest|budget/i;

interface Row {
  from: string;
  line: number;
  column: number;
  specifier: string;
  to: string;
}
interface AuditResult {
  bypasses: Row[];
  viaEntry: Row[];
  bypassCount: number;
  viaEntryCount: number;
  diagnosticCount: number;
}
interface ToolCallResult {
  content: { type: string; text: string }[];
  isError?: boolean;
  structuredContent?: AuditResult;
}

const scratch: string[] = [];
function scratchDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  scratch.push(dir);
  return dir;
}
const servers: RpcProcess[] = [];
afterEach(async () => {
  for (const server of servers.splice(0)) await server.close();
});
afterAll(() => {
  for (const dir of scratch) rmSync(dir, { recursive: true, force: true });
});

function row(from: string, line: number, column: number, specifier: string, to: string): Row {
  return { from, line, column, specifier, to };
}

async function callAudit(rpc: RpcProcess, args: Record<string, unknown>): Promise<ToolCallResult> {
  const response = await rpc.request("tools/call", { name: "audit_public_entry", arguments: args });
  if (response.error !== undefined) throw new Error(response.error.message);
  return response.result as unknown as ToolCallResult;
}

/** What Kiro does with a power's mcp.json: ${NAME} is replaced from the environment it was started in. */
function expand(value: string, env: Record<string, string>): string {
  return value.replace(/\$\{(\w+)\}/g, (_all, name: string) => env[name] ?? "");
}

describe("public-entry-audit: package and offline launch", () => {
  it("has the package files and starts from a copied folder with spaces in its path, offline, with one tool", async () => {
    const plugin = JSON.parse(readFileSync(join(POWER, "plugin.json"), "utf8")) as Record<string, unknown>;
    expect(plugin.$schema).toBe("https://agent-plugins.org/schemas/1.0.0/plugin.schema.json");
    expect(plugin.name).toBe("public-entry-audit");
    expect(plugin.version).toBe("1.0.0");
    expect(plugin.description).toBe("Find imports that reach past a folder\u2019s public entry point. Show each caller, source line and target file.");
    expect(plugin.keywords).toEqual(["public entry audit", "public entry point", "deep imports"]);
    expect((plugin.author as { name: string }).name).toBe("HauntMap");

    const skill = readFileSync(join(POWER, "skills", "audit-public-entry", "SKILL.md"), "utf8");
    const front = /^---\n([\s\S]*?)\n---\n/.exec(skill);
    expect(front).not.toBeNull();
    expect(front?.[1]).toContain("name: audit-public-entry");
    expect(front?.[1]).toContain("description: Check a folder\u2019s public entry point and show which outside files use it or reach directly into the folder.");
    expect(skill).toContain("audit_public_entry");

    const readme = readFileSync(join(POWER, "README.md"), "utf8");
    for (const word of ["HAUNTMAP_AUDIT_DIST", "HAUNTMAP_WORKSPACE", "audit_public_entry", "kiro-cli powers install", "pnpm build:mcp"]) expect(readme, word).toContain(word);

    const files = [join(POWER, "plugin.json"), join(POWER, "mcp.json"), join(POWER, "README.md"), join(POWER, "skills", "audit-public-entry", "SKILL.md")];
    for (const file of files) {
      const text = readFileSync(file, "utf8");
      expect(text, file).not.toMatch(NO_DASH);
      expect(text, file).not.toMatch(FORBIDDEN);
      expect(text.charCodeAt(0), file).not.toBe(0xfeff);
      expect(text, file).not.toContain("\r");
    }
    const raw = readFileSync(join(POWER, "mcp.json"), "utf8");
    expect(raw).not.toMatch(/(^|[^A-Za-z])[A-Za-z]:[\\/]/);
    expect(raw).not.toMatch(/adria/i);

    // The copy lives in a folder whose path has spaces, as an installed power does.
    const copy = join(scratchDir("hauntmap pe audit "), "installed powers", "public entry audit");
    mkdirSync(join(copy, ".."), { recursive: true });
    cpSync(POWER, copy, { recursive: true });
    const mcp = JSON.parse(readFileSync(join(copy, "mcp.json"), "utf8")) as { mcpServers: Record<string, { type?: string; command: string; args: string[]; env?: Record<string, string> }> };
    expect(Object.keys(mcp.mcpServers)).toEqual(["public-entry-audit"]);
    const server = mcp.mcpServers["public-entry-audit"];
    if (server === undefined) throw new Error("no server entry");
    expect(server.command).toBe("node");
    expect(server.env).toEqual({ HAUNTMAP_AUDIT_DIST: "${HAUNTMAP_AUDIT_DIST}", HAUNTMAP_WORKSPACE: "${HAUNTMAP_WORKSPACE}" });

    // Network access is blocked by a preload that records and refuses every connection attempt.
    const guard = join(scratchDir("hauntmap pe guard "), "no network.cjs");
    const log = `${guard}.log`;
    writeFileSync(
      guard,
      [
        'const net = require("node:net"); const dns = require("node:dns"); const fs = require("node:fs");',
        `const note = (what) => { fs.appendFileSync(${JSON.stringify(log)}, what + "\\n"); throw new Error("network blocked: " + what); };`,
        'net.Socket.prototype.connect = function (...a) { note("connect " + JSON.stringify(a[0])); };',
        'dns.lookup = function (host) { note("lookup " + host); };',
        'if (globalThis.fetch) globalThis.fetch = async (u) => note("fetch " + u);',
        "",
      ].join("\n"),
    );
    const base = { ...process.env } as Record<string, string>;
    const given = { HAUNTMAP_AUDIT_DIST: SERVER, HAUNTMAP_WORKSPACE: REPO };
    const env: Record<string, string> = { ...base, ...given, NODE_OPTIONS: `--require "${guard.replace(/\\/g, "/")}"`, HTTP_PROXY: "http://127.0.0.1:9", HTTPS_PROXY: "http://127.0.0.1:9" };
    const resolved: Record<string, string> = {};
    for (const [name, value] of Object.entries(server.env ?? {})) resolved[name] = expand(value, given);
    const args = server.args.map((arg) => expand(arg, given));
    const rpc = new RpcProcess("", copy, { args, env: { ...env, ...resolved } });
    servers.push(rpc);
    await rpc.initialize();
    const listed = await rpc.request("tools/list");
    const tools = (listed.result as { tools: { name: string; inputSchema: { required?: string[] } }[] }).tools;
    expect(tools.map((tool) => tool.name)).toEqual(["audit_public_entry"]);
    expect(tools[0]?.inputSchema.required).toEqual(["root", "entry"]);
    expect(existsSync(log), existsSync(log) ? readFileSync(log, "utf8") : "").toBe(false);
    for (const line of rpc.stdoutLines) expect(() => JSON.parse(line) as unknown, line).not.toThrow();

    // A clear message when either variable is missing.
    for (const missing of ["HAUNTMAP_AUDIT_DIST", "HAUNTMAP_WORKSPACE"]) {
      const without = { ...base, ...given, NODE_OPTIONS: "" } as Record<string, string>;
      delete without[missing];
      const down = new RpcProcess("", copy, { args, env: { ...without, ...Object.fromEntries(Object.entries(resolved).filter(([name]) => name !== missing)) } });
      servers.push(down);
      if (down.child.exitCode === null) await new Promise<void>((done) => down.child.once("exit", () => done()));
      expect(down.child.exitCode, missing).toBe(1);
      expect(down.stderr, missing).toContain("HAUNTMAP_AUDIT_DIST");
      expect(down.stderr, missing).toContain("HAUNTMAP_WORKSPACE");
      expect(down.stdoutLines).toEqual([]);
    }
  }, 60_000);
});

describe("public-entry-audit: bundled manor", () => {
  it("returns the six bypass rows and the one entry row of src/config/index.ts, with their targets", async () => {
    const rpc = new RpcProcess(SERVER, REPO);
    servers.push(rpc);
    await rpc.initialize();
    const result = await callAudit(rpc, { root: "public/demo/manor/before", entry: "src/config/index.ts" });
    expect(result.isError).toBeUndefined();
    const value = result.structuredContent as AuditResult;
    expect(value.bypasses).toEqual([
      row("src/notifications/mailer.ts", 3, 1, "../config/env", "src/config/env.ts"),
      row("src/orders/cart.ts", 3, 1, "../config/limits", "src/config/limits.ts"),
      row("src/orders/discounts.ts", 1, 1, "../config/flags", "src/config/flags.ts"),
      row("src/orders/shipping.ts", 1, 1, "../config/limits", "src/config/limits.ts"),
      row("src/payments/fees.ts", 1, 1, "../config/limits", "src/config/limits.ts"),
      row("src/payments/gateway.ts", 1, 1, "../config/env", "src/config/env.ts"),
    ]);
    expect(value.viaEntry).toEqual([row("src/shared/logger.ts", 1, 1, "../config", "src/config/index.ts")]);
    expect(value.bypassCount).toBe(6);
    expect(value.viaEntryCount).toBe(1);
    expect(value.diagnosticCount).toBe(expectedManor().diagnostics.length);
    expect(JSON.parse(result.content[0]?.text ?? "null")).toEqual(value);
  }, 60_000);
});

describe("public-entry-audit: folder edges and repeat imports", () => {
  it("counts each location, takes type imports, re-exports and literal import(), and skips config-old, inside imports and unresolved targets", async () => {
    const manifest = JSON.parse(readFileSync(join(REPO, "tests", "kiro", "fixtures", "public-entry.json"), "utf8")) as TreeManifest;
    const workspace = repoTemp("public-entry-");
    scratch.push(workspace);
    materialize(manifest, workspace);
    const ctx = createContext(workspace);
    const result = await auditPublicEntryTool(ctx, { root: "app", entry: "config/index.ts" });
    if (!result.ok) throw new Error(result.error.message);
    expect(result.value.bypasses).toEqual([
      row("features/a.ts", 1, 1, "../config/env", "config/env.ts"),
      row("features/a.ts", 2, 1, "../config/env", "config/env.ts"),
      row("features/a.ts", 3, 1, "../config/types", "config/types.ts"),
      row("features/b.ts", 1, 1, "../config/deep/secret", "config/deep/secret.ts"),
      row("features/b.ts", 2, 27, "../config/flags", "config/flags.ts"),
      row("features/c.ts", 1, 1, "../config/types", "config/types.ts"),
    ]);
    expect(result.value.viaEntry).toEqual([row("features/a.ts", 5, 1, "../config", "config/index.ts")]);
    expect(result.value.bypassCount).toBe(6);
    expect(result.value.viaEntryCount).toBe(1);
    // One import ("../config/missing") has no target file, so the scan reports it.
    expect(result.value.diagnosticCount).toBe(1);
    // The folder config-old is a different folder: its importer a.ts line 4 is in no list.
    expect(JSON.stringify(result.value)).not.toContain("config-old");
    expect(readdirSync(join(workspace, "app")).sort()).toEqual(["config", "config-old", "features"]);
  }, 60_000);
});

describe("public-entry-audit: empty result and errors", () => {
  it("returns two empty lists for a valid entry with no outside callers, and the shared error codes otherwise", async () => {
    const manifest = JSON.parse(readFileSync(join(REPO, "tests", "kiro", "fixtures", "public-entry.json"), "utf8")) as TreeManifest;
    const workspace = repoTemp("public-entry-");
    scratch.push(workspace);
    materialize(manifest, workspace);
    const ctx = createContext(workspace);

    const empty = await auditPublicEntryTool(ctx, { root: "app", entry: "features/b.ts" });
    if (!empty.ok) throw new Error(empty.error.message);
    expect(empty.value.bypasses).toEqual([]);
    expect(empty.value.viaEntry).toEqual([]);
    expect(empty.value.bypassCount).toBe(0);
    expect(empty.value.viaEntryCount).toBe(0);

    const missing = await auditPublicEntryTool(ctx, { root: "app", entry: "config/absent.ts" });
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.error.code).toBe("module-not-found");

    const outside = await auditPublicEntryTool(ctx, { root: "..", entry: "config/index.ts" });
    expect(outside.ok).toBe(false);
    if (!outside.ok) expect(outside.error.code).toBe("root-outside-workspace");

    const bad = await auditPublicEntryTool(ctx, { root: "app" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.error.code).toBe("invalid-arguments");

    // Over the wire an error has the shape of the other tools: isError and {"error":{"code","message"}}.
    const rpc = new RpcProcess(SERVER, REPO);
    servers.push(rpc);
    await rpc.initialize();
    const failed = await callAudit(rpc, { root: "public/demo/manor/before", entry: "src/config/absent.ts" });
    expect(failed.isError).toBe(true);
    const body = JSON.parse(failed.content[0]?.text ?? "null") as { error: { code: string; message: string } };
    expect(body.error.code).toBe("module-not-found");
    expect(typeof body.error.message).toBe("string");
    const escaped = await callAudit(rpc, { root: "../outside", entry: "x.ts" });
    expect(escaped.isError).toBe(true);
    expect((JSON.parse(escaped.content[0]?.text ?? "null") as { error: { code: string } }).error.code).toBe("root-outside-workspace");
  }, 60_000);
});
