import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Inspector } from "../../src/components/Inspector";
import type { Investigation } from "../../src/contracts/types";
import { wingEntrance } from "../../src/features/investigation/entrance";
import { appInvestigation, expectedManor, packedFiles } from "../kiro/appPath";
import { openedStore } from "./storeHarness";

// Spec public-entrance, requirements 2 and 4.1. The seven rows of src/config are written by hand from the audit
// (docs/acceptance/public-entry-audit/README.md) and each one is looked up in public/demo/manor/before/expected.json.

afterEach(cleanup);

const AROUND = [
  { from: "src/notifications/mailer.ts", line: 3, to: "src/config/env.ts" },
  { from: "src/orders/cart.ts", line: 3, to: "src/config/limits.ts" },
  { from: "src/orders/discounts.ts", line: 1, to: "src/config/flags.ts" },
  { from: "src/orders/shipping.ts", line: 1, to: "src/config/limits.ts" },
  { from: "src/payments/fees.ts", line: 1, to: "src/config/limits.ts" },
  { from: "src/payments/gateway.ts", line: 1, to: "src/config/env.ts" },
];
const USE = [{ from: "src/shared/logger.ts", line: 1, to: "src/config/index.ts" }];

const ROW_TEXT = [
  "src/notifications/mailer.ts:3 imports env.ts",
  "src/orders/cart.ts:3 imports limits.ts",
  "src/orders/discounts.ts:1 imports flags.ts",
  "src/orders/shipping.ts:1 imports limits.ts",
  "src/payments/fees.ts:1 imports limits.ts",
  "src/payments/gateway.ts:1 imports env.ts",
];

let manorCache: Investigation | null = null;
async function manor(): Promise<Investigation> {
  manorCache ??= await appInvestigation(packedFiles("manor/before"), "manor/before");
  return manorCache;
}

function sourcesOf(sample: string): Record<string, string> {
  return Object.fromEntries(packedFiles(sample).map((f) => [f.path, f.text]));
}

function pick(rows: { from: string; line: number; to: string | null }[]) {
  return rows.map((r) => ({ from: r.from, line: r.line, to: r.to }));
}

describe("panel data for a wing (4.1)", () => {
  it("gives exactly the seven rows of src/config, each in expected.json", async () => {
    const data = wingEntrance(await manor(), "src/config");
    expect(data).not.toBeNull();
    expect(data?.entry).toBe("src/config/index.ts");
    expect(pick(data?.around ?? [])).toEqual(AROUND);
    expect(pick(data?.use ?? [])).toEqual(USE);
    const listed = expectedManor().imports as (ReturnType<typeof expectedManor>["imports"][number] & { line: number; column: number })[];
    for (const row of [...(data?.around ?? []), ...(data?.use ?? [])]) {
      const hit = listed.filter((r) => r.from === row.from && r.to === row.to && r.line === row.line && r.column === row.column && r.specifier === row.specifier && r.resolution === "local");
      expect(hit, `${row.from}:${row.line}`).toHaveLength(1);
    }
    const outside = expectedManor().imports.filter((r) => r.resolution === "local" && r.to?.startsWith("src/config/") === true && !r.from.startsWith("src/config/"));
    expect(outside).toHaveLength(7);
  });

  it("gives nothing for a wing with no index file, and for the root", async () => {
    const inv = await manor();
    const withIndex = new Set(inv.modules.filter((m) => /\/index\.(ts|tsx|js|jsx)$/.test(m.id)).map((m) => m.id.slice(0, m.id.lastIndexOf("/"))));
    expect([...withIndex].sort()).toEqual(["src/catalog", "src/config"]);
    for (const wing of Object.keys(expectedManor().wings)) {
      const id = `src/${wing}`;
      if (withIndex.has(id)) expect(wingEntrance(inv, id), id).not.toBeNull();
      else expect(wingEntrance(inv, id), id).toBeNull();
    }
    expect(wingEntrance(inv, "(root)")).toBeNull();
    expect(wingEntrance(inv, "src/nowhere")).toBeNull();
  });
});

describe("the Entrance section of the wing panel (2)", () => {
  async function openConfig() {
    const inv = await manor();
    const ctx = openedStore(inv, sourcesOf("manor/before"));
    act(() => ctx.store.actions.select({ kind: "wing", wing: "src/config" }, { from: "dom" }));
    render(<Inspector store={ctx.store} />);
    return { ...ctx, inv };
  }

  it("shows the entrance file, the two counts and the limit sentence, with the rows hidden behind a button for seven rows", async () => {
    await openConfig();
    expect(screen.getByRole("heading", { level: 3, name: "Entrance" })).toBeTruthy();
    expect(screen.getByText("Entrance file: index.ts")).toBeTruthy();
    expect(screen.getByText("Counts every local import, whatever the preset.")).toBeTruthy();
    expect(screen.getByRole("heading", { level: 4, name: "Go around the entrance (6)" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 4, name: "Use the entrance (1)" })).toBeTruthy();
    const toggle = screen.getByRole("button", { name: "Show the 7 imports" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByRole("button", { name: /imports env\.ts$/ })).toBeNull();
  });

  it("shows the seven rows, in order, once the button is pressed", async () => {
    await openConfig();
    fireEvent.click(screen.getByRole("button", { name: "Show the 7 imports" }));
    const toggle = screen.getByRole("button", { name: "Hide the 7 imports" });
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    const around = screen.getByRole("list", { name: "Go around the entrance (6)" });
    expect(within(around).getAllByRole("button").map((b) => b.textContent)).toEqual(ROW_TEXT);
    const use = screen.getByRole("list", { name: "Use the entrance (1)" });
    expect(within(use).getAllByRole("button").map((b) => b.textContent)).toEqual(["src/shared/logger.ts:1 imports index.ts"]);
    fireEvent.click(toggle);
    expect(screen.getByRole("button", { name: "Show the 7 imports" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Go around the entrance (6)" })).toBeNull();
  });

  it("opens the source line of a row in the relation card, as the Evidence view does", async () => {
    const { store, inv } = await openConfig();
    fireEvent.click(screen.getByRole("button", { name: "Show the 7 imports" }));
    fireEvent.click(screen.getByRole("button", { name: "src/payments/gateway.ts:1 imports env.ts" }));
    const record = inv.imports.find((r) => r.from === "src/payments/gateway.ts" && r.to === "src/config/env.ts");
    const selection = store.getState().selection;
    expect(selection).toEqual({ kind: "relation", relationId: record?.relationId, occurrenceId: record?.occurrenceId });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("src/payments/gateway.ts imports src/config/env.ts");
    const excerpt = screen.getByRole("region", { name: "Source excerpt" });
    const first = sourcesOf("manor/before")["src/payments/gateway.ts"]?.split(/\r?\n/)[0];
    expect(within(excerpt).getAllByRole("listitem")[0]?.textContent).toBe(`1 ${first}`);
    expect(within(excerpt).getAllByRole("listitem").find((li) => li.getAttribute("aria-current") === "true")?.textContent).toBe(`1 ${first}`);
  });

  it("starts closed again for the next wing", async () => {
    const { store } = await openConfig();
    fireEvent.click(screen.getByRole("button", { name: "Show the 7 imports" }));
    act(() => store.actions.select({ kind: "wing", wing: "src/catalog" }, { from: "dom" }));
    expect(screen.getByRole("heading", { level: 3, name: "Entrance" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Hide the/ })).toBeNull();
  });

  it("shows no Entrance section for a wing with no index file", async () => {
    const inv = await manor();
    const ctx = openedStore(inv, sourcesOf("manor/before"));
    act(() => ctx.store.actions.select({ kind: "wing", wing: "src/orders" }, { from: "dom" }));
    render(<Inspector store={ctx.store} />);
    expect(screen.getByText("Modules: 9")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Entrance" })).toBeNull();
    expect(screen.queryByText(/entrance/i)).toBeNull();
  });
});

describe("six rows or fewer, and an empty group", () => {
  async function folder(callers: number) {
    const files = [
      { path: "lib/index.ts", text: 'export * from "./a";\n' },
      { path: "lib/a.ts", text: "export const a = 1;\n" },
      ...Array.from({ length: callers }, (_unused, n) => ({ path: `use${n + 1}.ts`, text: 'import { a } from "./lib/a";\nexport const x = a;\n' })),
    ].map((f) => ({ ...f, bytes: new TextEncoder().encode(f.text).length }));
    const inv = await appInvestigation(files, "t");
    const ctx = openedStore(inv, null);
    act(() => ctx.store.actions.select({ kind: "wing", wing: "lib" }, { from: "dom" }));
    render(<Inspector store={ctx.store} />);
  }

  it("shows the six rows with no toggle button, and `Use the entrance (0)` with no list", async () => {
    await folder(6);
    expect(screen.queryByRole("button", { name: /^(Show|Hide) the/ })).toBeNull();
    expect(screen.getByRole("heading", { level: 4, name: "Go around the entrance (6)" })).toBeTruthy();
    expect(within(screen.getByRole("list", { name: "Go around the entrance (6)" })).getAllByRole("button")).toHaveLength(6);
    expect(screen.getByRole("heading", { level: 4, name: "Use the entrance (0)" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Use the entrance (0)" })).toBeNull();
  });

  it("hides the rows behind the button at seven rows", async () => {
    await folder(7);
    expect(screen.getByRole("button", { name: "Show the 7 imports" })).toBeTruthy();
    expect(screen.queryByRole("list", { name: "Go around the entrance (7)" })).toBeNull();
  });
});
