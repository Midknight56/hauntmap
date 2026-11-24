import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compareInvestigations } from "../../src/analysis/graph/compare";
import type { Investigation } from "../../src/contracts/types";
import { place } from "../../src/features/compare/placement";
import { buildUnionRequest, extendLayout, type UnionGraph } from "../../src/features/compare/unionLayout";
import type { LayoutResult } from "../../src/scene/layout/types";
import { createCompareStore, type CompareStore } from "../../src/features/compare/store";
import { analysisApi } from "../../src/features/investigation/analysisApi";
import { relationIdFor } from "./ids";
import { registerCompare } from "../../src/features/compare/register";
import { openLiveSnapshot } from "../../src/features/liveSnapshot/openLiveSnapshot";
import { DEFAULT_ANALYSIS_OPTIONS } from "../../src/analysis";
import { validateInvestigation } from "../../src/contracts/validate";
import { REPO } from "./loadFolder";
import { createHarness, layoutSettled, openManorBefore, type Harness } from "./storeHarness";

function compareStoreFor(h: Harness): CompareStore {
  return createCompareStore({ store: h.store, analysisApi, analysisClient: h.analysisClient, loadSample: h.loadSample, base: h.base, place });
}

const liveSnapshot = (): Investigation => JSON.parse(readFileSync(join(REPO, "public", "demo", "live.json"), "utf8")) as Investigation;

describe("bug 1: the earlier side of a new newer side", () => {
  it("bug 1: live snapshot after Revised manor compares with the shown newer manor", async () => {
    const h = createHarness();
    await openManorBefore(h);
    const cs = compareStoreFor(h);
    await cs.actions.compareWithSample();
    expect(cs.getState().shown).toBe("after");
    const shown = h.store.getState().investigation as Investigation;
    expect(shown.sourceLabel).toBe("manor/after");

    const live = liveSnapshot();
    registerCompare(h.registry, cs);
    const body = readFileSync(join(REPO, "public", "demo", "live.json"), "utf8");
    const outcome = await openLiveSnapshot({
      store: h.store,
      registry: h.registry,
      base: "/",
      fetchImpl: (async () => new Response(body, { status: 200, headers: { "content-type": "application/json" } })) as typeof fetch,
      loadSample: h.loadSample,
      analysisClient: h.analysisClient,
      defaults: DEFAULT_ANALYSIS_OPTIONS,
      validate: validateInvestigation,
    });
    expect(outcome).toBe("loaded");
    const state = cs.getState();
    expect(state.status).toBe("active");
    expect(state.before?.label).toBe("manor/after");
    expect(state.before?.investigation).toBe(shown);
    expect(state.after?.label).toBe(live.sourceLabel);

    // The expected numbers come from the data: a direct comparison of the revised manor with the live file.
    const expected = compareInvestigations(shown, live);
    if (!expected.ok) throw new Error(expected.error.message);
    expect(state.result?.cyclicComponentsBefore).toBe(expected.result.cyclicComponentsBefore);
    expect(state.result?.cyclicComponentsAfter).toBe(expected.result.cyclicComponentsAfter);
    expect(state.result?.removedRelations.map((r) => r.relationId)).toEqual(expected.result.removedRelations.map((r) => r.relationId));
    const summary = relationIdFor("src/notifications/receipt.ts", "src/orders/summary.ts", "import", "value");
    expect(state.result?.removedRelations.map((r) => r.relationId)).toContain(summary);
    expect(state.result?.cyclicComponentsBefore).toBe(0);
    expect(state.result?.cyclicComponentsAfter).toBe(0);
    expect(h.store.getState().status).toBe(`Live snapshot loaded: ${live.sourceLabel} (${live.modules.length} modules) is the newer snapshot; manor/after is the older one.`);
  });

  it("bug 1: with Earlier shown, the shown earlier side stays the earlier side", async () => {
    const h = createHarness();
    const original = await openManorBefore(h);
    const cs = compareStoreFor(h);
    await cs.actions.compareWithSample();
    cs.actions.show("before");
    await layoutSettled(h.store);
    const live = liveSnapshot();
    await cs.actions.compareWith({ kind: "investigation", snapshot: { label: live.sourceLabel, investigation: live, sourceText: null } }, h.store.getState().layout?.layoutKey ?? null, original);
    expect(cs.getState().before?.label).toBe("manor/before");
    expect(cs.getState().after?.label).toBe(live.sourceLabel);
  });
});

describe("bug 10: rooms of a lower folder keep their place", () => {
  it("bug 10: an upper folder grows by one room that fits in the gap and the lower file stays at y 832", () => {
    // The case of confirm.cjs: two expanded wings in one column, 680 units apart, and one file added to the upper one.
    const wings = ["up", "down"].map((wing, i) => ({ wing, x: 0, y: i * 800, w: 256, h: 120, moduleCount: 1, expanded: true, rank: i, shownIds: [`${wing}/a.ts`], hiddenCount: 0 }));
    const rooms = wings.map((w) => ({ id: w.shownIds[0] as string, wing: w.wing, x: 24, y: w.y + 32, w: 96, h: 64, label: "a.ts" }));
    const layout: LayoutResult = {
      layoutVersion: 1,
      layoutKey: "before",
      engine: { name: "dagre", version: "fixture" },
      wings,
      rooms,
      grouped: [],
      doors: [],
      sealed: [],
      corridors: [],
      bounds: { x: -32, y: -32, w: 320, h: 1000 },
      stats: { ms: 0, nodeCount: 0, edgeCount: 0 },
    };
    const modules = [...rooms.map((r) => ({ id: r.id, wing: r.wing, membership: "both" as const })), { id: "up/b.ts", wing: "up", membership: "after" as const }];
    const graph = { modules, drawn: [], boundaries: [] } as unknown as UnionGraph;
    const request = buildUnionRequest(graph, ["up", "down"], new Map(wings.map((w) => [w.wing, w.shownIds] as const)), "static-value", "dagre");
    const out = extendLayout(layout, graph, request, place, "after");
    const up = out.layout.wings.find((w) => w.wing === "up");
    const down = out.layout.wings.find((w) => w.wing === "down");
    expect(out.addedRoomIds).toEqual(["up/b.ts"]);
    expect((up?.y ?? 0) + (up?.h ?? 0)).toBe(200);
    expect(out.layout.rooms.find((r) => r.id === "down/a.ts")?.y).toBe(832);
    expect(down?.y).toBe(800);
    expect(out.movedRoomIds).toEqual([]);
  });
});
