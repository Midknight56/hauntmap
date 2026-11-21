import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Inspector } from "../../src/components/Inspector";
import { StatusRegion } from "../../src/components/StatusRegion";
import { STEP_COPY } from "../../src/features/demo/steps";
import type { CompareState, CompareStore } from "../../src/features/compare/store";
import { registerCompare } from "../../src/features/compare/register";
import { createRegistry } from "../../src/features/investigation/registry";
import { openedStore } from "./storeHarness";

afterEach(cleanup);

/** True when the text joins two words with a hyphen or a dash. */
const dashed = (text: string): boolean => /\p{L}[-\u2010-\u2015]\p{L}|\d-\p{L}/u.test(text);

describe("the words of the tour (round 2)", () => {
  it("step 2 explains why the loop is already shown on the map", () => {
    expect(STEP_COPY.loop.instruction).toContain("The looping corridor on the map already shows the cycle");
    expect(STEP_COPY.loop.instruction).toBe(
      "The looping corridor on the map already shows the cycle. Open Dependency loops and choose the loop of 3 modules.",
    );
  });

  it("no step joins two words with a hyphen or dash", () => {
    for (const { title, instruction } of Object.values(STEP_COPY)) {
      expect(dashed(title), title).toBe(false);
      expect(dashed(instruction.replace(/src\/\S+/g, "")), instruction).toBe(false);
    }
  });
});

describe("status region search mirroring (round 2)", () => {
  it("treats 'No module matches' as mirrored so it does not duplicate the search popup on screen", () => {
    const { store } = openedStore("triad");
    act(() => store.actions.setStatus('No module matches "zz<>"%".'));
    const { container } = render(<StatusRegion store={store} />);
    const p = container.querySelector(".status-region");
    expect(p).not.toBeNull();
    expect(p?.getAttribute("data-mirrored")).toBe("");
  });
});

describe("inspector comparison explanation (round 2)", () => {
  it("explains when a selected relation was removed in the newer snapshot", () => {
    const { store } = openedStore("cycle");
    const registry = createRegistry();
    // Removed relation: a -> b
    const removedRelId = JSON.stringify([
      "src/a.ts",
      ["local", "src/b.ts"],
      "import",
      "value",
    ]);

    const compareState = {
      status: "active",
      panelOpen: false,
      shown: "after",
      before: { label: "cycle/before" },
      after: { label: "cycle/after" },
      result: {
        schemaVersion: 1,
        preset: "static-value",
        before: { label: "cycle/before", moduleCount: 3, relationCount: 3 },
        after: { label: "cycle/after", moduleCount: 3, relationCount: 2 },
        cyclicComponentsBefore: 1,
        cyclicComponentsAfter: 0,
        removedRelations: [
          {
            relationId: removedRelId,
            from: "src/a.ts",
            to: "src/b.ts",
            specifier: "./b",
            resolution: "local",
          },
        ],
        addedRelations: [],
        changedModules: [],
        removedModules: [],
        addedModules: [],
        identical: false,
      },
      detail: {
        identical: false,
        moduleChanges: [],
        relationChangesByModule: {},
      },
    } as unknown as CompareState;

    const mockCompareStore: CompareStore = {
      getState: () => compareState,
      subscribe: () => () => undefined,
      actions: {} as CompareStore["actions"],
    };
    registerCompare(registry, mockCompareStore);

    act(() => {
      // Clear imports of 'cycle' in store so occurrences is empty for this relation, simulating the 'after' snapshot where it is removed
      const currentInv = store.getState().investigation!;
      store.actions.openInvestigation(
        {
          ...currentInv,
          imports: currentInv.imports.filter((r) => r.relationId !== removedRelId),
        },
        null,
        { demo: false },
      );
      store.actions.select({ kind: "relation", relationId: removedRelId }, { from: "dom" });
    });

    const view = render(<Inspector store={store} />);
    expect(view.container.textContent).toContain(
      "This relation was removed in the newer snapshot: it is no longer an import in this revision.",
    );
    expect(view.container.textContent).not.toContain("This relation is not in the investigation.");
  });
});
