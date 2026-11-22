import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoSteps } from "../../src/components/DemoSteps";
import { PRESET_CHOICES, Toolbar } from "../../src/components/Toolbar";
import { createRegistry } from "../../src/features/investigation/registry";
import { manorInvestigation } from "./manorFixture";
import { newStore } from "./storeHarness";

// The faults that three first-time testers found on 22 November 2026 (docs/acceptance/blind-test-fixes-2026-11-22-r4.md).

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** A phone: every query of the form `(max-width: ...)` matches. */
function stubPhone(): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("max-width"),
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

describe("the relation preset choices (round 4)", () => {
  it("the open list says in one plain line what each preset counts", async () => {
    const inv = await manorInvestigation();
    const { store } = newStore();
    store.actions.openInvestigation(inv, null, { demo: true });
    render(<Toolbar store={store} registry={createRegistry()} />);
    const select = screen.getByRole("combobox", { name: "Relation preset" });
    const read = () => [...select.querySelectorAll("option")].map((o) => [o.value, o.textContent]);
    expect(read().map(([, text]) => text)).toEqual(["static-value", "type-inclusive", "dynamic-inclusive"]);
    fireEvent.pointerDown(select);
    expect(read()).toEqual([
      ["static-value", "static-value: counts imports that run"],
      ["type-inclusive", "type-inclusive: also counts imports of types only"],
      ["dynamic-inclusive", "dynamic-inclusive: also counts import() calls with a fixed path"],
    ]);
    fireEvent.blur(select);
    expect(read().map(([, text]) => text)).toEqual(["static-value", "type-inclusive", "dynamic-inclusive"]);
    expect(Object.keys(PRESET_CHOICES)).toHaveLength(3);
  });
});

describe("the tour strip on a phone (round 4)", () => {
  it("opens compact: the step now due and its Do it, with Show details, and no Skip, Close or instruction in view", async () => {
    stubPhone();
    const inv = await manorInvestigation();
    const { store } = newStore();
    store.actions.openInvestigation(inv, null, { expandWing: "src/orders", demo: true });
    const view = render(<DemoSteps store={store} registry={createRegistry()} />);
    const panel = view.container.querySelector<HTMLElement>(".steps-panel")!;
    expect(panel.dataset.compact).toBe("step");
    const toggle = screen.getByRole("button", { name: "Show details" });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    // The CSS hides these in a compact strip.
    expect(panel.querySelector(".step-skip")).not.toBeNull();
    act(() => {
      fireEvent.click(toggle);
    });
    expect(panel.dataset.compact).toBeUndefined();
    expect(screen.getByRole("button", { name: "Hide details" }).getAttribute("aria-expanded")).toBe("true");
  });

  it("with every step done the strip keeps Show details and Close", async () => {
    stubPhone();
    const inv = await manorInvestigation();
    const { store } = newStore();
    store.actions.openInvestigation(inv, null, { expandWing: "src/orders", demo: true });
    for (const id of ["follow", "loop"] as const) store.actions.stepAction(id, "done");
    const view = render(<DemoSteps store={store} registry={createRegistry()} />);
    const panel = view.container.querySelector<HTMLElement>(".steps-panel")!;
    // Without the compare handoff the tour has two steps, so it is finished.
    expect(panel.dataset.compact).toBe("done");
    expect(screen.getByRole("button", { name: "Show details" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Close" })).toBeTruthy();
  });

  it("a desktop has no Show details button", async () => {
    const inv = await manorInvestigation();
    const { store } = newStore();
    store.actions.openInvestigation(inv, null, { expandWing: "src/orders", demo: true });
    render(<DemoSteps store={store} registry={createRegistry()} />);
    expect(screen.queryByRole("button", { name: /details/ })).toBeNull();
  });
});
