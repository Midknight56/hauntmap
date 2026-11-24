import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { DemoSteps } from "../../src/components/DemoSteps";
import { LoopsPanel } from "../../src/components/LoopsPanel";
import { CompareControl } from "../../src/features/compare/CompareControl";
import { ComparisonDock } from "../../src/features/compare/ComparisonDock";
import { place } from "../../src/features/compare/placement";
import { registerCompare } from "../../src/features/compare/register";
import { createCompareStore, type CompareStore } from "../../src/features/compare/store";
import { analysisApi } from "../../src/features/investigation/analysisApi";
import { analyzeFiles, analyzeFolder, nodeSha256, REPO } from "./loadFolder";
import { createHarness, flush, layoutSettled, openManorBefore, type Harness } from "./storeHarness";

afterEach(cleanup);

const OUTSIDE = join(REPO, "tests", "outside-test", "fixtures");
const shop = (side: "earlier" | "newer") => analyzeFolder(join(OUTSIDE, side, "shop"), "local:shop", ".txt");

function compareStore(h: Harness): CompareStore {
  const cs = createCompareStore({ store: h.store, analysisApi, analysisClient: h.analysisClient, loadSample: h.loadSample, base: h.base, place, sha256Hex: nodeSha256 });
  registerCompare(h.registry, cs);
  return cs;
}

async function openShop(side: "earlier" | "newer"): Promise<Harness> {
  const h = createHarness();
  h.store.actions.openInvestigation(await shop(side), null, { demo: false });
  await layoutSettled(h.store);
  return h;
}

describe("bug 4: the loops list, the counts and the closed route in the interface", () => {
  it("bug 4: the Dependency loops list shows 2 loops for earlier/shop, one button for each, and the evidence trail follows either", async () => {
    const h = await openShop("earlier");
    act(() => h.store.actions.openLoops());
    render(<LoopsPanel store={h.store} />);
    expect(screen.getByText("2 loops")).toBeTruthy();
    const buttons = within(screen.getByRole("list", { name: "Loops" })).getAllByRole("button");
    expect(buttons.map((b) => b.textContent)).toEqual(["2 modules: a.ts, c.ts", "3 modules: a.ts, b.ts, c.ts"]);
    for (const [index, modules] of [["0", ["a.ts", "c.ts"]], ["1", ["a.ts", "b.ts", "c.ts"]]] as const) {
      fireEvent.click(buttons[Number(index)] as HTMLElement);
      const filter = h.store.getState().routeFilter;
      expect(filter?.kind).toBe("witness");
      if (filter?.kind === "witness") {
        expect(filter.modules).toEqual(modules);
        expect(filter.relationIds).toHaveLength(modules.length);
      }
    }
  });

  it("bug 4: the list says `And N more` for the loops a group leaves out", async () => {
    const names = Array.from({ length: 8 }, (_, i) => `m${i}`);
    const files = names.map((name) => {
      const text = names.filter((other) => other !== name).map((other) => `import "./${other}";\n`).join("");
      return { path: `${name}.ts`, text, bytes: Buffer.byteLength(text, "utf8") };
    });
    const h = createHarness();
    h.store.actions.openInvestigation(await analyzeFiles(files, "local:clique"), null, { demo: false });
    await layoutSettled(h.store);
    act(() => h.store.actions.openLoops());
    render(<LoopsPanel store={h.store} />);
    const list = screen.getByRole("list", { name: "Loops" });
    expect(within(list).getAllByRole("button")).toHaveLength(50);
    // Simple cycles of the complete directed graph on 8 modules: the sum over k of C(8, k) * (k - 1)!.
    const exact = 28 + 112 + 420 + 1344 + 3360 + 5760 + 5040;
    expect(within(list).getByText(`And ${exact - 50} more loops among the 8 modules around m0.ts.`)).toBeTruthy();
    expect(screen.getByText(`${exact} loops`)).toBeTruthy();
  });

  it("bug 4: comparing earlier/shop with newer/shop shows loops 2 to 1 in the dock and names the closed route in the panel", async () => {
    const h = await openShop("earlier");
    const cs = compareStore(h);
    const newer = await shop("newer");
    render(
      <>
        <CompareControl store={h.store} />
        <ComparisonDock />
      </>,
    );
    await act(async () => {
      await flush();
    });
    await act(async () => {
      await cs.actions.compareWith({ kind: "investigation", snapshot: { label: newer.sourceLabel, investigation: newer, sourceText: null } }, h.store.getState().layout?.layoutKey ?? null);
    });
    expect(cs.getState().result?.cyclicComponentsBefore).toBe(2);
    expect(cs.getState().result?.cyclicComponentsAfter).toBe(1);
    expect(h.store.getState().status).toContain("loops 2 \u2192 1");
    expect(document.querySelector(".count-loops")?.textContent).toBe("2 \u2192 1");
    act(() => cs.actions.openPanel());
    const panel = screen.getByRole("region", { name: "Compare revisions" });
    expect(within(panel).getByText("Loops under static-value: 2 \u2192 1")).toBeTruthy();
    const closed = within(panel).getByRole("list", { name: "Closed loops (1)" });
    expect(within(closed).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["a.ts \u2192 c.ts \u2192 a.ts"]);
  });
});

describe("bug 5: Revised manor as the newer side of an open investigation", () => {
  it("bug 5: with earlier/shop open the menu offers Revised manor next to the bundled pair, and the earlier side stays local:shop", async () => {
    const h = await openShop("earlier");
    const cs = compareStore(h);
    render(<CompareControl store={h.store} />);
    await act(async () => {
      await flush();
    });
    fireEvent.click(screen.getByRole("button", { name: "Compare revisions" }));
    const panel = screen.getByRole("region", { name: "Compare revisions" });
    expect(within(panel).getAllByRole("button").map((b) => b.textContent)).toEqual(["Revised manor", "Bundled manor pair", "Review HauntMap's own change"]);
    await act(async () => {
      fireEvent.click(within(panel).getByRole("button", { name: "Revised manor" }));
      await flush();
    });
    await act(async () => {
      await flush();
    });
    const state = cs.getState();
    expect(state.status).toBe("active");
    expect(state.before?.label).toBe("local:shop");
    expect(state.after?.label).toBe("manor/after");
    expect(within(screen.getByRole("region", { name: "Compare revisions" })).getByText(/^Earlier: local:shop/)).toBeTruthy();
    expect(h.store.getState().investigation?.sourceLabel).toBe("manor/after");
  });
});

describe("bug 7: Replay of Reveal a loop while Newer is shown", () => {
  it("bug 7: Replay switches to Earlier first and opens the original three file loop with its three steps", async () => {
    const h = createHarness();
    await openManorBefore(h);
    h.store.actions.openInvestigation(h.store.getState().investigation as NonNullable<ReturnType<typeof h.store.getState>["investigation"]>, h.store.getState().sourceText, { expandWing: "src/orders", demo: true });
    await layoutSettled(h.store);
    const cs = compareStore(h);
    render(<DemoSteps store={h.store} registry={h.registry} />);
    const loopStep = (): HTMLElement => document.querySelector("[data-step=\"loop\"]") as HTMLElement;
    await act(async () => {
      fireEvent.click(within(loopStep()).getByRole("button", { name: "Do it" }));
      await flush();
    });
    expect(loopStep().getAttribute("data-status")).toBe("done");
    await act(async () => {
      await cs.actions.compareWithSample();
    });
    expect(cs.getState().shown).toBe("after");
    expect(h.store.getState().investigation?.sourceLabel).toBe("manor/after");

    await act(async () => {
      fireEvent.click(within(loopStep()).getByRole("button", { name: "Replay" }));
      await flush();
    });
    expect(cs.getState().shown).toBe("before");
    expect(h.store.getState().investigation?.sourceLabel).toBe("manor/before");
    const panel = h.store.getState().panel;
    expect(panel.kind).toBe("loops");
    if (panel.kind === "loops") {
      expect(panel.report?.components).toHaveLength(1);
      expect(panel.chosen).toBe(0);
    }
    const filter = h.store.getState().routeFilter;
    expect(filter?.kind).toBe("witness");
    if (filter?.kind === "witness") expect(filter.modules).toHaveLength(3);
  });
});
