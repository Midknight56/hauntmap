import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { compareInvestigations } from "../../src/analysis/graph/compare";
import { changedImportsOf } from "../../src/features/compare/routeChanges";
import { FIXTURES, REPO, analyzeFiles, readFolder, readSourcesJson } from "./loadFolder";

// The imports behind a closed or an opened loop route (item 2). The two version fixture is the tree of the second
// and of the third commit of the demo repository that tools/make-demo-repo.mjs builds.

const DEMO = join(FIXTURES, "demo-repo");
// Set HAUNTMAP_CREW_DEMO_REPO to tools/make-demo-repo.mjs of the hauntmap-crew repository to check the fixture against it.
const MAKE_DEMO_REPO = process.env["HAUNTMAP_CREW_DEMO_REPO"] ?? "";

async function demoPair() {
  const before = await analyzeFiles(readFolder(join(DEMO, "second"), ".txt"), "demo/second");
  const after = await analyzeFiles(readFolder(join(DEMO, "third"), ".txt"), "demo/third");
  const outcome = compareInvestigations(before, after);
  if (!outcome.ok) throw new Error(outcome.error.message);
  return { before, after, ...outcome };
}

const snapshot = (investigation: Awaited<ReturnType<typeof demoPair>>["before"], files: ReturnType<typeof readFolder>) => ({
  label: investigation.sourceLabel,
  investigation,
  sourceText: new Map(files.map((f) => [f.path, f.text] as const)),
});

describe("the two version fixture under tests/compare/fixtures/demo-repo", () => {
  it("compares as loops 1 to 1, with the closed route and the opened route of expected.json", async () => {
    const expected = JSON.parse(readFileSync(join(DEMO, "expected.json"), "utf8")) as Record<string, unknown>;
    const { result, detail } = await demoPair();
    expect(result.cyclicComponentsBefore).toBe(expected["cyclicComponentsBefore"]);
    expect(result.cyclicComponentsAfter).toBe(expected["cyclicComponentsAfter"]);
    expect(result.changedModules).toEqual(expected["changedModules"]);
    expect(result.addedModules).toEqual(expected["addedModules"]);
    expect(detail.closedLoops).toEqual(expected["closedLoops"]);
    expect(detail.openedLoops).toEqual(expected["openedLoops"]);
  });

  const built = MAKE_DEMO_REPO !== "" && existsSync(MAKE_DEMO_REPO);
  it.skipIf(!built)("holds the files of the second and the third commit that make-demo-repo.mjs builds", async () => {
    const { makeDemoRepo } = (await import(/* @vite-ignore */ pathToFileURL(MAKE_DEMO_REPO).href)) as { makeDemoRepo(folder: string): Promise<void> };
    const temp = mkdtempSync(join(tmpdir(), "hauntmap-demo-repo-"));
    try {
      const repo = join(temp, "repo");
      await makeDemoRepo(repo);
      const log = execFileSync("git", ["-C", repo, "log", "--format=%H", "--reverse"], { encoding: "utf8" }).trim().split("\n");
      expect(log).toHaveLength(3);
      for (const [folder, commit] of [["second", log[1]], ["third", log[2]]] as const) {
        const names = execFileSync("git", ["-C", repo, "ls-tree", "-r", "--name-only", commit as string], { encoding: "utf8" }).trim().split("\n").sort();
        expect(readFolder(join(DEMO, folder), ".txt").map((f) => f.path)).toEqual(names);
        for (const file of readFolder(join(DEMO, folder), ".txt")) {
          expect(file.text, `${folder}/${file.path}`).toBe(execFileSync("git", ["-C", repo, "show", `${commit as string}:${file.path}`], { encoding: "utf8" }));
        }
      }
    } finally {
      rmSync(temp, { recursive: true, force: true });
    }
  });
});

describe("changedImportsOf: the changed imports behind a route", () => {
  it("a closed route gives the removed import of the earlier version: src/payments.ts line 1, importing ./orders", async () => {
    const { before, result, detail } = await demoPair();
    const earlier = snapshot(before, readFolder(join(DEMO, "second"), ".txt"));
    const route = detail.closedLoops[0] as string[];
    const found = changedImportsOf(route, result.removedRelations, earlier);
    expect(found.map((c) => [c.record.from, c.record.line, c.record.specifier, c.record.to])).toEqual([["src/payments.ts", 1, "./orders", "src/orders.ts"]]);
    expect(found[0]?.relation.relationId).toBe(result.removedRelations[0]?.relationId);
  });

  it("an opened route gives each added import of the newer version as its own entry, in route order: src/notices.ts line 1, then src/receipts.ts line 1", async () => {
    const { after, result, detail } = await demoPair();
    const newer = snapshot(after, readFolder(join(DEMO, "third"), ".txt"));
    const route = detail.openedLoops[0] as string[];
    const found = changedImportsOf(route, result.addedRelations, newer);
    expect(found.map((c) => [c.record.from, c.record.line, c.record.specifier])).toEqual([
      ["src/notices.ts", 1, "./receipts"],
      ["src/receipts.ts", 1, "./notices"],
    ]);
  });

  it("gives nothing for a step that no changed relation covers, and for a type only relation, which no loop of the default preset holds", async () => {
    const { before, result } = await demoPair();
    const earlier = snapshot(before, readFolder(join(DEMO, "second"), ".txt"));
    expect(changedImportsOf(["src/orders.ts", "src/payments.ts", "src/orders.ts"], result.removedRelations, earlier)).toHaveLength(1);
    expect(changedImportsOf(["src/orders.ts", "src/receipts.ts", "src/orders.ts"], result.removedRelations, earlier)).toEqual([]);
    const typeOnly = result.removedRelations.map((r) => ({ ...r, dependencyKind: "type" as const }));
    expect(changedImportsOf(["src/orders.ts", "src/payments.ts", "src/orders.ts"], typeOnly, earlier)).toEqual([]);
  });

  it("the manor pair: the closed route holds the removed import src/notifications/receipt.ts line 3, importing ../orders/checkout", async () => {
    const read = (side: string) => readSourcesJson(join(REPO, "public", "demo", "manor", side, "sources.json"));
    const beforeFiles = read("before");
    const before = await analyzeFiles(beforeFiles, "manor/before");
    const after = await analyzeFiles(read("after"), "manor/after");
    const outcome = compareInvestigations(before, after);
    if (!outcome.ok) throw new Error(outcome.error.message);
    const found = changedImportsOf(outcome.detail.closedLoops[0] as string[], outcome.result.removedRelations, snapshot(before, beforeFiles));
    expect(found.map((c) => [c.record.from, c.record.line, c.record.specifier])).toEqual([["src/notifications/receipt.ts", 3, "../orders/checkout"]]);
  });
});
