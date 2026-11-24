import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compareInvestigations } from "../../src/analysis/graph/compare";
import { LOOPS_PER_GROUP, findCycles, loopCount } from "../../src/analysis/graph/cycles";
import { analyzeFiles, analyzeFolder, readFolder, REPO } from "../compare/loadFolder";

const OUTSIDE = join(REPO, "tests", "outside-test", "fixtures");

describe("bug 4: a loop is a distinct route", () => {
  it("bug 4: earlier/shop lists two loops, the shorter first, and counts two", async () => {
    const earlier = await analyzeFolder(join(OUTSIDE, "earlier", "shop"), "earlier/shop", ".txt");
    const report = findCycles(earlier, "static-value");
    expect(report.components.map((c) => c.witness.modules)).toEqual([
      ["a.ts", "c.ts"],
      ["a.ts", "b.ts", "c.ts"],
    ]);
    expect(report.omitted).toBeUndefined();
    expect(loopCount(report)).toBe(2);
    // Every route has its own evidence: one relation for each module, each leaving that module.
    for (const c of report.components) expect(c.witness.relationIds).toHaveLength(c.witness.modules.length);
  });

  it("bug 4: comparing earlier/shop with newer/shop shows 2 to 1 and names the closed route", async () => {
    const earlier = await analyzeFolder(join(OUTSIDE, "earlier", "shop"), "earlier/shop", ".txt");
    const newer = await analyzeFolder(join(OUTSIDE, "newer", "shop"), "newer/shop", ".txt");
    const outcome = compareInvestigations(earlier, newer);
    if (!outcome.ok) throw new Error(outcome.error.message);
    expect(outcome.result.cyclicComponentsBefore).toBe(2);
    expect(outcome.result.cyclicComponentsAfter).toBe(1);
    expect(outcome.result.removedRelations.map((r) => `${r.from} > ${r.to}`)).toEqual(["a.ts > c.ts"]);
    expect(outcome.detail.closedLoops).toEqual([["a.ts", "c.ts", "a.ts"]]);
    expect(outcome.detail.openedLoops).toEqual([]);
  });

  it("bug 4: a group with more routes than the cap lists the cap, shortest first, and counts the rest", async () => {
    // Every module imports every other module: 8 modules have 8 * 7 / 2 two module routes and many longer ones.
    const names = Array.from({ length: 8 }, (_, i) => `m${i}`);
    const files = names.map((name) => {
      const text = names.filter((other) => other !== name).map((other) => `import "./${other}";\n`).join("");
      return { path: `${name}.ts`, text, bytes: Buffer.byteLength(text, "utf8") };
    });
    const investigation = await analyzeFiles(files, "clique");
    const report = findCycles(investigation, "static-value");
    expect(report.components).toHaveLength(LOOPS_PER_GROUP);
    const lengths = report.components.map((c) => c.witness.modules.length);
    expect(lengths).toEqual([...lengths].sort((a, b) => a - b));
    expect(lengths.slice(0, 28)).toEqual(Array(28).fill(2));
    // The simple cycles of the complete directed graph on 8 modules: the sum over k of C(8, k) * (k - 1)!.
    const exact = [2, 3, 4, 5, 6, 7, 8].reduce((sum, k) => sum + choose(8, k) * factorial(k - 1), 0);
    expect(report.omitted).toEqual([{ members: names.map((n) => `${n}.ts`), count: exact - LOOPS_PER_GROUP, atLeast: false }]);
    expect(loopCount(report)).toBe(exact);
    expect(JSON.stringify(findCycles(investigation, "static-value"))).toBe(JSON.stringify(report));
  });

  it("bug 4: a dense group of 14 modules ends within its limits and says that more may exist", async () => {
    const names = Array.from({ length: 14 }, (_, i) => `n${String(i).padStart(2, "0")}`);
    const files = names.map((name) => {
      const text = names.filter((other) => other !== name).map((other) => `import "./${other}";\n`).join("");
      return { path: `${name}.ts`, text, bytes: Buffer.byteLength(text, "utf8") };
    });
    const investigation = await analyzeFiles(files, "dense");
    const started = Date.now();
    const report = findCycles(investigation, "static-value");
    expect(Date.now() - started).toBeLessThan(10_000);
    expect(report.components).toHaveLength(LOOPS_PER_GROUP);
    expect(report.components.every((c) => c.witness.modules.length === 2)).toBe(true);
    expect(report.omitted?.[0]?.atLeast).toBe(true);
    expect(loopCount(report)).toBeGreaterThan(LOOPS_PER_GROUP);
  });

  it("bug 4: the fixture folder is read as the browser reads it", () => {
    expect(readFolder(join(OUTSIDE, "earlier", "shop"), ".txt").map((f) => f.path)).toEqual(["a.ts", "b.ts", "c.ts"]);
  });
});

function factorial(n: number): number {
  return n <= 1 ? 1 : n * factorial(n - 1);
}
function choose(n: number, k: number): number {
  return factorial(n) / (factorial(k) * factorial(n - k));
}
