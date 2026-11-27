import { describe, expect, it } from "vitest";
import { entranceOf, sortEntrance } from "../../src/analysis/index";

// The shared rule of the public entrance (spec public-entrance, requirement 1). The expected lists are written by
// hand from the paths below.

interface Rec {
  from: string;
  to: string | null;
  resolution: "local" | "external" | "unresolved" | "unsupported";
  line: number;
  column: number;
}

function rec(from: string, to: string | null, line = 1, column = 1, resolution: Rec["resolution"] = "local"): Rec {
  return { from, to, resolution, line, column };
}

describe("entranceOf", () => {
  it("takes the first index file in the resolver order, directly in the folder", () => {
    expect(entranceOf(["a/index.js", "a/index.tsx", "a/index.ts"], "a")).toBe("a/index.ts");
    expect(entranceOf(["a/index.jsx", "a/index.js"], "a")).toBe("a/index.js");
    expect(entranceOf(["a/index.jsx"], "a")).toBe("a/index.jsx");
    expect(entranceOf(["a/index.tsx", "a/index.jsx"], "a")).toBe("a/index.tsx");
  });

  it("finds nothing when the folder has no index file of the four", () => {
    expect(entranceOf(["a/main.ts", "a/b/index.ts", "a/index.mts", "a/index.mjs"], "a")).toBeNull();
    expect(entranceOf([], "a")).toBeNull();
    expect(entranceOf(["a-old/index.ts"], "a")).toBeNull();
  });

  it("has no entrance for an empty folder name, the folder of top level files", () => {
    expect(entranceOf(["index.ts", "a.ts"], "")).toBeNull();
  });
});

describe("sortEntrance", () => {
  const entry = "lib/index.ts";

  it("sorts outside imports into go around and use, by caller, line and column", () => {
    const records = [
      rec("z.ts", "lib/b.ts", 2, 1),
      rec("y.ts", "lib/index.ts", 1, 1),
      rec("a.ts", "lib/b.ts", 3, 5),
      rec("a.ts", "lib/b.ts", 3, 1),
      rec("a.ts", "lib/c.ts", 1, 1),
    ];
    const out = sortEntrance(records, entry);
    expect(out.bypasses.map((r) => [r.from, r.line, r.column])).toEqual([
      ["a.ts", 1, 1],
      ["a.ts", 3, 1],
      ["a.ts", 3, 5],
      ["z.ts", 2, 1],
    ]);
    expect(out.viaEntry.map((r) => r.from)).toEqual(["y.ts"]);
  });

  it("skips inside imports, imports of another folder with a similar name, and records that are not local", () => {
    const records = [
      rec("lib/a.ts", "lib/b.ts"),
      rec("lib/a.ts", "lib/index.ts"),
      rec("x.ts", "lib-old/b.ts"),
      rec("x.ts", null, 1, 1, "external"),
      rec("x.ts", null, 2, 1, "unresolved"),
      rec("x.ts", "other/b.ts"),
    ];
    expect(sortEntrance(records, entry)).toEqual({ bypasses: [], viaEntry: [] });
  });

  it("counts a file of a nested folder as inside, and an import of it from outside as going around", () => {
    const out = sortEntrance([rec("x.ts", "lib/deep/secret.ts"), rec("lib/deep/secret.ts", "lib/index.ts")], entry);
    expect(out.bypasses.map((r) => r.to)).toEqual(["lib/deep/secret.ts"]);
    expect(out.viaEntry).toEqual([]);
  });

  it("returns the records themselves, so a caller keeps every field", () => {
    const record = { ...rec("x.ts", "lib/b.ts"), occurrenceId: "o1" };
    expect(sortEntrance([record], entry).bypasses[0]).toBe(record);
  });

  it("treats an entry with no folder as having every file inside, as the audit does", () => {
    expect(sortEntrance([rec("a.ts", "b.ts")], "index.ts")).toEqual({ bypasses: [], viaEntry: [] });
  });
});
