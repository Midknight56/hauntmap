import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { SourceExcerpt, excerpt } from "../../src/components/SourceExcerpt";
import { excerptLines } from "../../src/features/compare/excerpt";
import { analyzeFolder, REPO } from "../compare/loadFolder";

afterEach(cleanup);

const OUTSIDE = join(REPO, "tests", "outside-test", "fixtures");

describe("bug 6: the source excerpt splits lines as the parser counts them", () => {
  it("bug 6: the import of b.ts in earlier/shop a.ts is reported on line 2 and the excerpt highlights import \"./b\";", async () => {
    const dir = join(OUTSIDE, "earlier", "shop");
    const investigation = await analyzeFolder(dir, "local:shop", ".txt");
    const text = readFileSync(join(dir, "a.ts.txt"), "utf8");
    expect(text).toContain("\u2028");
    const record = investigation.imports.find((r) => r.from === "a.ts" && r.to === "b.ts");
    expect(record?.line).toBe(2);
    const marked = excerpt(text, record?.line ?? 0).find((l) => l.line === record?.line);
    expect(marked?.text).toBe('import "./b";');
    expect(excerptLines(text, record?.line ?? 0).find((l) => l.line === record?.line)?.text).toBe('import "./b";');
    // The same, as the inspector draws it.
    render(<SourceExcerpt text={text} line={record?.line ?? 0} hasSource />);
    const current = screen.getAllByRole("listitem").find((li) => li.getAttribute("aria-current") === "true");
    expect(current?.textContent).toBe('2 import "./b";');
  });

  it("bug 6: U+2029, a lone carriage return and a line feed also end a line, and a trailing break adds none", () => {
    const text = "one\u2029two\rthree\nfour\r\nfive\n";
    expect(excerpt(text, 3).map((l) => l.text)).toEqual(["one", "two", "three", "four", "five"]);
    expect(excerptLines(text, 5).map((l) => l.line)).toEqual([3, 4, 5]);
    expect(excerpt(text, 6)).toEqual([]);
  });
});
