import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DemoSteps } from "../../src/components/DemoSteps";
import { createRegistry } from "../../src/features/investigation/registry";
import { manorInvestigation } from "./manorFixture";
import { newStore } from "./storeHarness";

afterEach(cleanup);

describe("tour step action buttons (round 3)", () => {
  it("shows Replay instead of Do it once a step is done, and removes Skip", async () => {
    const inv = await manorInvestigation();
    const { store } = newStore();
    store.actions.openInvestigation(inv, null, { expandWing: "src/orders", demo: true });

    const registry = createRegistry();
    const view = render(<DemoSteps store={store} registry={registry} />);

    // Initially, step 1 has Do it and Skip
    const followStep = view.container.querySelector('li[data-step="follow"]');
    expect(followStep).not.toBeNull();
    const initialButtons = followStep!.querySelectorAll(".step-actions button");
    expect(initialButtons).toHaveLength(2);
    expect(initialButtons[0]?.textContent?.trim()).toBe("Do it");
    expect(initialButtons[1]?.textContent?.trim()).toBe("Skip");

    // Complete step 1
    store.actions.stepAction("follow", "done");
    view.rerender(<DemoSteps store={store} registry={registry} />);

    // Now, step 1 should show Replay and no Skip button
    const updatedButtons = followStep!.querySelectorAll(".step-actions button");
    expect(updatedButtons).toHaveLength(1);
    expect(updatedButtons[0]?.textContent?.trim()).toBe("Replay");
    expect(screen.queryByRole("button", { name: "Do it" })?.closest('li[data-step="follow"]')).toBeNull();
  });
});
