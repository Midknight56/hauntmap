import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { chooseFolder, openLocalDialog } from "./helpers";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const OUTSIDE = join(REPO, "tests", "outside-test", "fixtures");

/** A copy of an outside test fixture folder named `shop`, with the `.txt` that keeps the sources out of the typecheck removed. */
function shop(side: "earlier" | "newer"): { dir: string; dispose(): void } {
  const parent = mkdtempSync(join(tmpdir(), "hauntmap-outside-"));
  const dir = join(parent, "shop");
  mkdirSync(dir);
  for (const name of readdirSync(join(OUTSIDE, side, "shop"))) cpSync(join(OUTSIDE, side, "shop", name), join(dir, name.replace(/\.txt$/, "")));
  return { dir, dispose: () => rmSync(parent, { recursive: true, force: true }) };
}

async function analyzeAndSave(page: Page, dir: string, withSource: boolean): Promise<void> {
  const dialog = await openLocalDialog(page);
  await chooseFolder(page, dir);
  await dialog.getByRole("button", { name: "Analyze" }).click();
  const box = dialog.getByRole("checkbox", { name: "Include source text" });
  await expect(box).toBeVisible();
  if (withSource) await box.check();
  await dialog.getByRole("button", { name: "Save investigation on this device" }).click();
  await expect(page.getByRole("status")).toContainText(/^Saved local:shop on this device/);
}

test.describe("bug 2: saves on this device", () => {
  test("bug 2: two folders named shop are both saved, both listed and forgotten one at a time", async ({ page }) => {
    const earlier = shop("earlier");
    const newer = shop("newer");
    try {
      await analyzeAndSave(page, earlier.dir, true);
      await page.reload();
      await analyzeAndSave(page, newer.dir, false);
      await page.reload();
      await page.getByRole("button", { name: "Analyze a local folder" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("heading", { name: "Saved on this device (2)" })).toBeVisible();
      const items = dialog.getByRole("list", { name: "Saved on this device (2)" }).getByRole("listitem");
      await expect(items).toHaveCount(2);
      const texts = await items.allTextContents();
      expect(texts.some((t) => /3 modules .* source text included/.test(t))).toBe(true);
      expect(texts.some((t) => /4 modules .* source text left out/.test(t))).toBe(true);
      await dialog.getByRole("button", { name: /^Forget local:shop \(4 modules,/ }).click();
      await expect(dialog.getByRole("heading", { name: "Saved on this device (1)" })).toBeVisible();
      await page.reload();
      await page.getByRole("button", { name: "Analyze a local folder" }).click();
      await expect(page.getByRole("list", { name: "Saved on this device (1)" }).getByRole("listitem")).toContainText([/3 modules .* source text included/]);
    } finally {
      earlier.dispose();
      newer.dispose();
    }
  });

  test("bug 2: a version 1 database keeps every save when the app upgrades it", async ({ page }) => {
    const live = JSON.parse(readFileSync(join(REPO, "public", "demo", "live.json"), "utf8")) as Record<string, unknown>;
    await page.goto("/");
    await page.evaluate(
      async ({ live }) => {
        await new Promise<void>((resolve, reject) => {
          const gone = indexedDB.deleteDatabase("hauntmap");
          gone.onsuccess = () => resolve();
          gone.onerror = () => reject(new Error("delete failed"));
        });
        const db = await new Promise<IDBDatabase>((resolve, reject) => {
          const open = indexedDB.open("hauntmap", 1);
          open.onupgradeneeded = () => open.result.createObjectStore("investigations", { keyPath: "label" });
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(new Error("open failed"));
        });
        await new Promise<void>((resolve, reject) => {
          const tx = db.transaction("investigations", "readwrite");
          for (const label of ["local:old-one", "local:old-two"]) tx.objectStore("investigations").put({ savedVersion: 1, label, savedAt: "2026-11-01T10:00:00.000Z", investigation: { ...live, sourceLabel: label }, sourceText: null });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(new Error("put failed"));
        });
        db.close();
      },
      { live },
    );
    await page.reload();
    await page.getByRole("button", { name: "Analyze a local folder" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("heading", { name: "Saved on this device (2)" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Open local:old-one" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Open local:old-two" })).toBeVisible();
    const version = await page.evaluate(
      () =>
        new Promise<{ version: number; stores: string[] }>((resolve) => {
          const open = indexedDB.open("hauntmap");
          open.onsuccess = () => {
            const out = { version: open.result.version, stores: Array.from(open.result.objectStoreNames) };
            open.result.close();
            resolve(out);
          };
        }),
    );
    expect(version).toEqual({ version: 2, stores: ["saves"] });
    await dialog.getByRole("button", { name: "Forget local:old-one" }).click();
    await expect(dialog.getByRole("button", { name: "Open local:old-two" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Open local:old-one" })).toHaveCount(0);
  });
});
