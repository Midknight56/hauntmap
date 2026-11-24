import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compareInvestigations } from "../../src/analysis/graph/compare";
import { DEFAULT_ANALYSIS_OPTIONS } from "../../src/contracts/options";
import { REPO, analyzeFiles, readSourcesJson } from "./loadFolder";

// The review of HauntMap's own change: the src folder at two saved versions of this repository, bundled under
// public/demo/own. The files are copies of old source, so each is compared with `git show` byte for byte.

const SIDES = [
  { side: "before", commit: "94b753b", files: 84 },
  { side: "after", commit: "7b6c722", files: 104 },
] as const;

const analysable = (path: string): boolean => DEFAULT_ANALYSIS_OPTIONS.includeExtensions.some((extension) => path.endsWith(extension));

function git(...args: string[]): Buffer {
  return execFileSync("git", args, { cwd: REPO, maxBuffer: 1 << 26 });
}

function commitFiles(commit: string): string[] {
  return git("ls-tree", "-r", "--name-only", commit, "src")
    .toString("utf8")
    .split("\n")
    .filter((name) => name !== "" && analysable(name));
}

function folderFiles(dir: string, prefix = ""): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const relative = prefix === "" ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) out.push(...folderFiles(join(dir, entry.name), relative));
    else if (analysable(entry.name)) out.push(relative);
  }
  return out.sort();
}

const ownDir = (side: string): string => join(REPO, "public", "demo", "own", side);

async function ownPair() {
  const before = await analyzeFiles(readSourcesJson(join(ownDir("before"), "sources.json")), "own/before");
  const after = await analyzeFiles(readSourcesJson(join(ownDir("after"), "sources.json")), "own/after");
  const outcome = compareInvestigations(before, after);
  if (!outcome.ok) throw new Error(outcome.error.message);
  return { before, after, ...outcome };
}

describe("the bundled review of HauntMap's own change (public/demo/own)", () => {
  for (const { side, commit, files } of SIDES) {
    it(`${side}: the bundled files match src at commit ${commit} byte for byte, and sources.json holds the same text`, () => {
      const wanted = commitFiles(commit);
      expect(wanted).toHaveLength(files);
      expect(existsSync(ownDir(side))).toBe(true);
      expect(folderFiles(ownDir(side))).toEqual([...wanted].sort());
      for (const name of wanted) {
        const saved = git("show", `${commit}:${name}`);
        const bundled = readFileSync(join(ownDir(side), ...name.split("/")));
        expect(bundled.equals(saved), `${side}/${name} differs from git show ${commit}:${name}`).toBe(true);
      }
      const packed = readSourcesJson(join(ownDir(side), "sources.json"));
      expect(packed.map((f) => f.path)).toEqual([...wanted].sort());
      for (const file of packed) expect(file.text, `${side}/${file.path} in sources.json`).toBe(git("show", `${commit}:${file.path}`).toString("utf8"));
    });
  }

  it("the comparison reports loops 0 to 2 under static-value, and 84 modules become 104", async () => {
    const { result } = await ownPair();
    expect(result.preset).toBe("static-value");
    expect(result.cyclicComponentsBefore).toBe(0);
    expect(result.cyclicComponentsAfter).toBe(2);
    expect(result.before.moduleCount).toBe(84);
    expect(result.after.moduleCount).toBe(104);
  });

  it("the two opened loops are the compare control with its register, and the scene index with its view, at the lines of the data", async () => {
    const { after, detail } = await ownPair();
    expect(detail.closedLoops).toEqual([]);
    expect(detail.openedLoops).toEqual([
      ["src/features/compare/CompareControl.tsx", "src/features/compare/register.ts", "src/features/compare/CompareControl.tsx"],
      ["src/scene/compare/index.ts", "src/scene/compare/view.ts", "src/scene/compare/index.ts"],
    ]);
    const lineOf = (from: string, to: string): number[] => after.imports.filter((r) => r.from === from && r.to === to).map((r) => r.line);
    expect(lineOf("src/features/compare/CompareControl.tsx", "src/features/compare/register.ts")).toEqual([4]);
    expect(lineOf("src/features/compare/register.ts", "src/features/compare/CompareControl.tsx")).toEqual([1]);
    expect(lineOf("src/scene/compare/index.ts", "src/scene/compare/view.ts")).toEqual([58]);
    expect(lineOf("src/scene/compare/view.ts", "src/scene/compare/index.ts")).toEqual([3]);
  });

  it("the analysis finds the same modules and the same import statements (file, specifier, line) as expected.json, which a plain text scan wrote", async () => {
    const { before, after } = await ownPair();
    for (const [side, investigation] of [["before", before], ["after", after]] as const) {
      const expected = JSON.parse(readFileSync(join(ownDir(side), "expected.json"), "utf8")) as { modules: { id: string }[]; imports: { from: string; specifier: string; line: number; column: number }[] };
      expect(investigation.modules.map((m) => m.id).sort()).toEqual(expected.modules.map((m) => m.id));
      const key = (r: { from: string; specifier: string; line: number; column: number }): string => JSON.stringify([r.from, r.line, r.column, r.specifier]);
      expect(investigation.imports.map(key).sort()).toEqual(expected.imports.map(key).sort());
    }
  });

  it("expected.json lists every module and every import line of each side, and the check scripts accept both folders", () => {
    for (const { side, files } of SIDES) {
      const expected = JSON.parse(readFileSync(join(ownDir(side), "expected.json"), "utf8")) as { modules: { id: string }[]; imports: { from: string; specifier: string; line: number }[] };
      expect(expected.modules).toHaveLength(files);
      expect(expected.imports.length).toBeGreaterThan(files);
    }
    for (const args of [["--import", "tsx", "scripts/pack-samples.ts", "--check"], ["scripts/check-expected.mjs"]]) {
      const run = spawnSync(process.execPath, args, { cwd: REPO, encoding: "utf8" });
      expect(run.status, run.stderr).toBe(0);
    }
    const listed = spawnSync(process.execPath, ["scripts/check-expected.mjs"], { cwd: REPO, encoding: "utf8" });
    expect(listed.stdout).toContain(join("public", "demo", "own", "before"));
    expect(listed.stdout).toContain(join("public", "demo", "own", "after"));
  });
});
