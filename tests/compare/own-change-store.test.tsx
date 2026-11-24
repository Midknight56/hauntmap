import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CompareControl } from "../../src/features/compare/CompareControl";
import { place } from "../../src/features/compare/placement";
import { registerCompare } from "../../src/features/compare/register";
import { createCompareStore, type CompareStore } from "../../src/features/compare/store";
import { NO_SOURCE_NOTE } from "../../src/features/compare/SelectedChange";
import { styleOf } from "../../src/features/compare/style";
import { analysisApi } from "../../src/features/investigation/analysisApi";
import { FIXTURES, nodeSha256, readFolder, sourceMapOf } from "./loadFolder";
import { createHarness, flush, layoutSettled, openManorBefore, type Harness } from "./storeHarness";

afterEach(cleanup);

const BUTTON = "Review HauntMap's own change";

function compareStore(h: Harness): CompareStore {
  const cs = createCompareStore({ store: h.store, analysisApi, analysisClient: h.analysisClient, loadSample: h.loadSample, base: h.base, place, sha256Hex: nodeSha256 });
  registerCompare(h.registry, cs);
  return cs;
}

async function settle(): Promise<void> {
  for (let i = 0; i < 6; i++) await act(async () => flush());
}

describe("the review of HauntMap's own change in the compare store", () => {
  it("opens from the landing screen with two requests for bundled files, compares them as loops 0 to 2 and frames the first new loop", async () => {
    const h = createHarness();
    const cs = compareStore(h);
    expect(h.store.getState().screen).toBe("landing");
    await act(async () => {
      await cs.actions.compareOwnChange();
    });
    await settle();
    expect(h.fetcher.urls).toEqual(["/demo/own/before/sources.json", "/demo/own/after/sources.json"]);
    const state = cs.getState();
    expect(state.status).toBe("active");
    expect([state.before?.label, state.after?.label]).toEqual(["own/before", "own/after"]);
    expect([state.result?.cyclicComponentsBefore, state.result?.cyclicComponentsAfter]).toEqual([0, 2]);
    expect(h.store.getState().screen).toBe("investigation");
    expect(h.store.getState().status).toContain("loops 0 \u2192 2");
    // The newer side is shown, and the wing of the first new loop is open.
    expect(h.store.getState().investigation?.sourceLabel).toBe("own/after");
    await layoutSettled(h.store);
    expect(h.store.getState().expandedWings).toEqual(["src/features/compare"]);
    const roomIds = h.store.getState().layout?.rooms.map((r) => r.id) ?? [];
    expect(roomIds).toContain("src/features/compare/CompareControl.tsx");
    expect(roomIds).toContain("src/features/compare/register.ts");
    // The scene is told which loop the first view frames.
    const style = styleOf(state);
    expect(style?.focusLoop?.modules).toEqual(["src/features/compare/CompareControl.tsx", "src/features/compare/register.ts"]);
    expect(style?.focusLoop?.relationIds).toHaveLength(2);
    expect(JSON.stringify(style?.focusLoop?.relationIds)).toContain("src/features/compare/register.ts");
  });

  it("a failed request leaves the screen as it was and says so in plain words without the word sample", async () => {
    const h = createHarness();
    const cs = compareStore(h);
    h.fetcher.failWith("own/after", 503);
    await act(async () => {
      await cs.actions.compareOwnChange();
    });
    expect(cs.getState().status).toBe("idle");
    expect(h.store.getState().screen).toBe("landing");
    const message = h.store.getState().status;
    expect(message).toMatch(/^The review of HauntMap's own change could not be loaded \(503\)\. Reload the page\.$/);
    expect(message).not.toMatch(/sample|simulated|synthetic|sandbox/i);
  });

  it("an ordinary comparison has no focus loop", async () => {
    const h = createHarness();
    await openManorBefore(h);
    const cs = compareStore(h);
    await act(async () => {
      await cs.actions.compareWithSample();
    });
    expect(cs.getState().status).toBe("active");
    expect(styleOf(cs.getState())).not.toHaveProperty("focusLoop");
  });
});

describe("the Compare revisions menu offers the review", () => {
  it("lists the button after the pair buttons and starts the review when it is activated", async () => {
    const h = createHarness();
    await openManorBefore(h);
    const cs = compareStore(h);
    render(<CompareControl store={h.store} />);
    await settle();
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Compare revisions" }));
    const panel = screen.getByRole("region", { name: "Compare revisions" });
    expect(within(panel).getAllByRole("button").map((b) => b.textContent)).toEqual(["Revised manor", BUTTON]);
    await user.click(within(panel).getByRole("button", { name: BUTTON }));
    await settle();
    expect(cs.getState().status).toBe("active");
    expect(cs.getState().before?.label).toBe("own/before");
    expect(cs.getState().result?.cyclicComponentsAfter).toBe(2);
  });
});

describe("loop routes in the panel are controls (item 2)", () => {
  async function demoComparison(withText = true) {
    const h = createHarness();
    const second = readFolder(join(FIXTURES, "demo-repo", "second"), ".txt");
    const third = readFolder(join(FIXTURES, "demo-repo", "third"), ".txt");
    const { analyze, selectSources, DEFAULT_ANALYSIS_OPTIONS } = await import("../../src/analysis");
    const investigate = async (files: typeof second, label: string) => {
      const selected = selectSources(files, label, DEFAULT_ANALYSIS_OPTIONS);
      if (!selected.ok) throw new Error("refused");
      return analyze(selected.sourceSet, DEFAULT_ANALYSIS_OPTIONS, nodeSha256, undefined, selected.diagnostics);
    };
    const before = await investigate(second, "demo/second");
    const after = await investigate(third, "demo/third");
    h.store.actions.openInvestigation(before, withText ? sourceMapOf(second) : null, { demo: false });
    await layoutSettled(h.store);
    const cs = compareStore(h);
    render(<CompareControl store={h.store} />);
    await settle();
    await act(async () => {
      await cs.actions.compareWith({ kind: "investigation", snapshot: { label: after.sourceLabel, investigation: after, sourceText: withText ? sourceMapOf(third) : null } }, h.store.getState().layout?.layoutKey ?? null);
    });
    await settle();
    act(() => cs.actions.openPanel());
    return { h, cs };
  }

  it("Tab reaches the route and Enter shows the changed imports with their source, in the version they belong to", async () => {
    await demoComparison();
    const user = userEvent.setup();
    const panel = screen.getByRole("region", { name: "Compare revisions" });
    const closed = "src/orders.ts \u2192 src/payments.ts \u2192 src/orders.ts";
    const opened = "src/notices.ts \u2192 src/receipts.ts \u2192 src/notices.ts";
    for (let presses = 0; presses < 60 && document.activeElement !== within(panel).getByRole("button", { name: closed }); presses++) await user.tab();
    expect(document.activeElement).toBe(within(panel).getByRole("button", { name: closed }));
    expect(within(panel).getByRole("button", { name: closed }).getAttribute("aria-expanded")).toBe("false");
    await user.keyboard("{Enter}");
    expect(within(panel).getByRole("button", { name: closed }).getAttribute("aria-expanded")).toBe("true");
    expect(within(panel).getAllByRole("button").map((b) => b.textContent)).toContain("Earlier src/payments.ts line 1 imports ./orders");

    for (let presses = 0; presses < 60 && document.activeElement !== within(panel).getByRole("button", { name: opened }); presses++) await user.tab();
    await user.keyboard("{Enter}");
    const names = within(panel).getAllByRole("button").map((b) => b.textContent);
    expect(names).toContain("Newer src/notices.ts line 1 imports ./receipts");
    expect(names).toContain("Newer src/receipts.ts line 1 imports ./notices");
    // The excerpt of the newer import comes from the newer text.
    expect(within(panel).getByText('1 import { receipt } from "./receipts";')).toBeTruthy();
    expect(within(panel).getByText('1 import { orderTotal } from "./orders";')).toBeTruthy();
  });

  it("a route whose version holds no source text says so instead of showing a line", async () => {
    await demoComparison(false);
    const user = userEvent.setup();
    const panel = screen.getByRole("region", { name: "Compare revisions" });
    await user.click(within(panel).getByRole("button", { name: "src/orders.ts \u2192 src/payments.ts \u2192 src/orders.ts" }));
    expect(within(panel).getByRole("button", { name: "Earlier src/payments.ts line 1 imports ./orders" })).toBeTruthy();
    expect(within(panel).getAllByText(NO_SOURCE_NOTE).length).toBeGreaterThan(0);
  });
});