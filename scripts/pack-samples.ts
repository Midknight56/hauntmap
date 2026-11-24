import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_ANALYSIS_OPTIONS } from "../src/contracts/options";

// Writes sources.json beside each sample: every source file path and its text, so that the app
// can load a sample with one request. `--check` writes nothing and fails when a file is stale.
// The two folders of the review of HauntMap's own change (`own/before`, `own/after`) also get an expected.json: their
// modules and their import statements, found by a plain text scan of the files. The analyzer is not used for it.
// Usage: tsx scripts/pack-samples.ts [--check] [sampleFolder ...]

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_SAMPLES = ["manor/before", "manor/after", "annex", "own/before", "own/after"].map((name) => join(REPO, "public", "demo", ...name.split("/")));

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function collect(dir: string, prefix: string, out: string[]): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relative = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) collect(join(dir, entry.name), relative, out);
    else if (DEFAULT_ANALYSIS_OPTIONS.includeExtensions.some((extension) => entry.name.endsWith(extension))) out.push(relative);
  }
}

/** The folders that get an expected.json from this script: the review of HauntMap's own change. */
const WITH_EXPECTED = new Set(["own/before", "own/after"].map((name) => join(REPO, "public", "demo", ...name.split("/"))));

interface ScannedImport {
  specifier: string;
  line: number;
  column: number;
}

const DECLARATION_WORDS = /^(?:export\s+(?:default|const|let|var|function|async|class|abstract|interface|enum|declare|namespace|type\s+\w+\s*(?:<[^=]*>)?\s*=)|import\s*\()/;

/**
 * The import and re-export statements of a source text, by line: a statement that starts a line with `import` or `export`
 * and ends in `from "x"` (on its own line or a later one), a side effect `import "x"`, and a literal `import("x")`.
 * Lines inside block comments and line comments are skipped. This is a check of the analyzer, not a second analyzer.
 */
export function scanImports(text: string): ScannedImport[] {
  const found: ScannedImport[] = [];
  const lines = text.split("\n");
  let inBlock = false;
  let pending: { line: number; column: number } | null = null;
  for (let index = 0; index < lines.length; index++) {
    let code = lines[index] as string;
    if (inBlock) {
      const end = code.indexOf("*/");
      if (end < 0) continue;
      code = " ".repeat(end + 2) + code.slice(end + 2);
      inBlock = false;
    }
    code = code.replace(/\/\*.*?\*\//g, (m) => " ".repeat(m.length));
    const open = code.indexOf("/*");
    if (open >= 0) {
      code = code.slice(0, open);
      inBlock = true;
    }
    if (/^\s*\/\//.test(code)) continue;
    const trimmed = code.trimStart();
    const column = code.length - trimmed.length + 1;
    if (pending === null) {
      for (const match of code.matchAll(/\bimport\(\s*["']([^"']+)["']\s*\)/g)) found.push({ specifier: match[1] as string, line: index + 1, column: (match.index ?? 0) + 1 });
      const effect = /^import\s+["']([^"']+)["']/.exec(trimmed);
      if (effect !== null) {
        found.push({ specifier: effect[1] as string, line: index + 1, column });
        continue;
      }
      if (!/^(?:import|export)\b/.test(trimmed) || DECLARATION_WORDS.test(trimmed)) continue;
      pending = { line: index + 1, column };
    }
    const from = /\bfrom\s+["']([^"']+)["']/.exec(code);
    if (from !== null) {
      found.push({ specifier: from[1] as string, line: pending.line, column: pending.column });
      pending = null;
    } else if (/;\s*(?:\/\/.*)?$/.test(code)) pending = null;
  }
  return found;
}

function packExpected(dir: string, paths: string[]): string {
  const imports = paths.flatMap((path) => scanImports(readFileSync(join(dir, ...path.split("/")), "utf8")).map((entry) => ({ from: path, ...entry })));
  const body = {
    comment: "Written by scripts/pack-samples.ts from the source text with a plain text scan of the import statements. The analyzer is not used.",
    modules: paths.map((id) => ({ id })),
    imports,
  };
  return `${JSON.stringify(body, null, 2)}\n`;
}

function packSample(dir: string): string {
  const paths: string[] = [];
  collect(dir, "", paths);
  paths.sort(compareText);
  const files = paths.map((path) => ({ path, text: readFileSync(join(dir, ...path.split("/")), "utf8") }));
  return `${JSON.stringify({ files }, null, 2)}\n`;
}

const args = process.argv.slice(2);
const check = args.includes("--check");
const folders = args.filter((arg) => arg !== "--check").map((arg) => resolve(arg));
const targets = folders.length > 0 ? folders : DEFAULT_SAMPLES;

let failed = false;
for (const dir of targets) {
  const outputs: [string, string][] = [[join(dir, "sources.json"), packSample(dir)]];
  if (WITH_EXPECTED.has(dir)) {
    const paths: string[] = [];
    collect(dir, "", paths);
    paths.sort(compareText);
    outputs.push([join(dir, "expected.json"), packExpected(dir, paths)]);
  }
  for (const [target, packed] of outputs) {
    if (check) {
      if (!existsSync(target)) {
        process.stderr.write(`${target} is missing; run pnpm pack:samples\n`);
        failed = true;
      } else if (readFileSync(target, "utf8") !== packed) {
        process.stderr.write(`${target} is stale; run pnpm pack:samples\n`);
        failed = true;
      }
    } else {
      writeFileSync(target, packed, "utf8");
      process.stdout.write(`wrote ${target}\n`);
    }
  }
}
process.exit(failed ? 1 : 0);
