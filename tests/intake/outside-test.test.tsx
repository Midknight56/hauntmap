import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createMemorySavedStore, recordKey } from "../../src/features/import/saved";
import type { SavedRecord } from "../../src/features/import/types";
import { FIXTURES, analyzeFolder, REPO } from "../compare/loadFolder";
import { installDirectoryInput, itemsOf, makeHarness, removeDirectoryInput } from "./dialogHarness";

void FIXTURES;
const OUTSIDE = join(REPO, "tests", "outside-test", "fixtures");

beforeAll(installDirectoryInput);
afterAll(removeDirectoryInput);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function saveOf(side: "earlier" | "newer", savedAt: string, withSource: boolean): Promise<SavedRecord> {
  const investigation = await analyzeFolder(join(OUTSIDE, side, "shop"), "local:shop", ".txt");
  return { savedVersion: 1, label: "local:shop", savedAt, investigation, sourceText: withSource ? { "a.ts": "export {};\n" } : null };
}

describe("bug 2: two folders with one name", () => {
  it("bug 2: two saves of different folders with the same folder name are both kept", async () => {
    const store = createMemorySavedStore();
    const earlier = await saveOf("earlier", "2026-11-24T05:00:00.000Z", true);
    const newer = await saveOf("newer", "2026-11-24T05:10:00.000Z", false);
    expect(earlier.investigation.modules).toHaveLength(3);
    expect(newer.investigation.modules).toHaveLength(4);
    await store.put(earlier);
    await store.put(newer);
    const listed = await store.list();
    expect(listed.map((r) => r.investigation.modules.length)).toEqual([4, 3]);
    expect(listed.map((r) => r.sourceText !== null)).toEqual([false, true]);
  });

  it("bug 2: saving the same investigation again updates its save and adds none", async () => {
    const store = createMemorySavedStore();
    await store.put(await saveOf("earlier", "2026-11-24T05:00:00.000Z", false));
    const again = await saveOf("earlier", "2026-11-24T06:00:00.000Z", true);
    await store.put(again);
    expect(await store.list()).toEqual([again]);
  });

  it("bug 2: the list shows both saves, tells them apart, and Forget removes only the chosen one", async () => {
    const store = createMemorySavedStore();
    const earlier = await saveOf("earlier", "2026-11-24T05:00:00.000Z", true);
    const newer = await saveOf("newer", "2026-11-24T05:10:00.000Z", false);
    await store.put(earlier);
    await store.put(newer);
    const h = makeHarness({ deps: { saved: store } });
    void h.open();
    await screen.findByRole("heading", { name: "Saved on this device (2)" });
    const items = itemsOf("Saved on this device (2)");
    expect(items[0]).toContain("local:shop \u00b7 4 modules \u00b7 saved 2026-11-24 05:10 UTC \u00b7 source text left out");
    expect(items[1]).toContain("local:shop \u00b7 3 modules \u00b7 saved 2026-11-24 05:00 UTC \u00b7 source text included");
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getAllByRole("button", { name: /^Forget local:shop/ })).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole("button", { name: "Forget local:shop (4 modules, saved 2026-11-24 05:10 UTC, source text left out)" }));
    await screen.findByRole("heading", { name: "Saved on this device (1)" });
    const left = await store.list();
    expect(left).toHaveLength(1);
    expect(recordKey(left[0] as SavedRecord)).toBe(recordKey(earlier));
    expect(left[0]?.sourceText).not.toBeNull();
    await waitFor(() => expect(h.store.statuses).toEqual(["Forgot local:shop."]));
  });
});
