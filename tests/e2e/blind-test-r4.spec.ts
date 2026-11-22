import { expect, test, type Page } from "@playwright/test";
import { openManor, sceneDebug, settled } from "./helpers";

const PHONE_360 = { width: 360, height: 640 };
const PHONE_390 = { width: 390, height: 844 };

function step(page: Page, id: string) {
  return page.locator(`[data-step="${id}"]`);
}

async function finishTour(page: Page): Promise<void> {
  for (const id of ["follow", "loop", "compare"]) {
    await step(page, id).getByRole("button", { name: "Do it" }).click();
    await settled(page);
    await expect(step(page, id)).toHaveAttribute("data-status", "done");
  }
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

test.describe("phone legend after the tour (round 4)", () => {
  for (const size of [PHONE_360, PHONE_390]) {
    test(`at ${size.width} x ${size.height}: every legend row is inside its box and nothing sits on it`, async ({ page }) => {
      await page.setViewportSize(size);
      await openManor(page);
      await settled(page);
      await finishTour(page);
      const legend = page.locator(".legend");
      await expect(legend).toBeVisible();
      await legend.scrollIntoViewIfNeeded();
      const report = await page.evaluate(() => {
        const rect = (el: Element): Box => {
          const r = el.getBoundingClientRect();
          return { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        };
        const legendEl = document.querySelector(".legend")!;
        const box = rect(legendEl);
        const rows = [...legendEl.querySelectorAll("li, p")].map((el) => ({ text: (el.textContent ?? "").slice(0, 30), ...rect(el) }));
        const others = [".toolbar-find", ".toolbar-search input", "button.toolbar-main", ".steps-panel", ".loops-panel", ".view", ".comparison-dock"]
          .map((selector) => {
            const el = document.querySelector(selector);
            return el && getComputedStyle(el).display !== "none" ? { selector, ...rect(el) } : null;
          })
          .filter((item): item is { selector: string } & Box => item !== null);
        return { box, rows, others };
      });
      const outside = report.rows.filter((row) => row.bottom > report.box.bottom + 0.5 || row.top < report.box.top - 0.5);
      expect(outside.map((row) => row.text), "legend rows that leave the legend box").toEqual([]);
      const covering = report.others.filter(
        (other) =>
          Math.min(other.right, report.box.right) > Math.max(other.left, report.box.left) &&
          Math.min(other.bottom, report.box.bottom) > Math.max(other.top, report.box.top),
      );
      expect(covering.map((other) => other.selector), "boxes that overlap the legend box").toEqual([]);
      for (const row of report.rows) {
        for (const other of report.others) {
          const overlap = Math.min(other.right, row.right) > Math.max(other.left, row.left) && Math.min(other.bottom, row.bottom) > Math.max(other.top, row.top);
          expect(overlap, `${other.selector} sits on the legend row "${row.text}"`).toBe(false);
        }
      }
    });
  }
});

test.describe("the first screen of the manor on a phone (round 4)", () => {
  for (const size of [PHONE_360, PHONE_390]) {
    test(`at ${size.width} x ${size.height}: the map takes most of the first screen and the tour is a strip that opens`, async ({ page }) => {
      await page.setViewportSize(size);
      await openManor(page);
      await settled(page);
      const view = (await page.locator(".view").boundingBox())!;
      expect(view.height / size.height, "the map is more than half of the screen height").toBeGreaterThanOrEqual(0.55);
      const panel = page.getByRole("region", { name: "Investigation steps" });
      const strip = (await panel.boundingBox())!;
      expect(strip.y + strip.height, "the whole tour strip is on the first screen").toBeLessThanOrEqual(size.height);
      expect(strip.height, "the strip is compact").toBeLessThanOrEqual(150);
      const toggle = panel.getByRole("button", { name: "Show details" });
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(panel.getByRole("button", { name: "Do it" })).toBeVisible();
      await expect(panel.getByRole("button", { name: "Skip" })).toBeHidden();
      await toggle.click();
      const open = panel.getByRole("button", { name: "Hide details" });
      await expect(open).toHaveAttribute("aria-expanded", "true");
      await expect(panel.getByText("Select src/orders/checkout.ts")).toBeVisible();
      await expect(panel.getByRole("button", { name: "Skip" }).first()).toBeVisible();
      await open.click();
      await expect(panel.getByRole("button", { name: "Show details" })).toHaveAttribute("aria-expanded", "false");
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });
  }

  test("the strip keeps its Do it button for every step, so the tour still finishes", async ({ page }) => {
    await page.setViewportSize(PHONE_360);
    await openManor(page);
    await settled(page);
    await finishTour(page);
    await expect(page.getByRole("region", { name: "Investigation steps" })).toContainText("3 of 3 steps");
  });
});

const PRESET_LINES: Record<string, string> = {
  "static-value": "static-value: counts imports that run",
  "type-inclusive": "type-inclusive: also counts imports of types only",
  "dynamic-inclusive": "dynamic-inclusive: also counts import() calls with a fixed path",
};

for (const size of [PHONE_360, { width: 1920, height: 1080 }]) {
  test(`at ${size.width} x ${size.height}: the open list of relation presets says what each choice counts`, async ({ page }) => {
    await page.setViewportSize(size);
    await openManor(page);
    await settled(page);
    if (size.width <= 720) await page.getByRole("button", { name: "More" }).click();
    const select = page.getByRole("combobox", { name: "Relation preset" });
    const read = () => select.locator("option").evaluateAll((els) => els.map((el) => [(el as HTMLOptionElement).value, el.textContent ?? ""]));
    // Closed, the box shows the short name. Opened (a click, or Alt and Down), the list shows one plain line for each choice.
    expect(Object.fromEntries(await read())).toEqual({ "static-value": "static-value", "type-inclusive": "type-inclusive", "dynamic-inclusive": "dynamic-inclusive" });
    await select.click();
    expect(Object.fromEntries(await read())).toEqual(PRESET_LINES);
    await select.press("Escape");
    expect(Object.fromEntries(await read())).toEqual({ "static-value": "static-value", "type-inclusive": "type-inclusive", "dynamic-inclusive": "dynamic-inclusive" });
    await select.focus();
    await select.press("Alt+ArrowDown");
    expect(Object.fromEntries(await read())).toEqual(PRESET_LINES);
    await select.press("Escape");
  });
}

// The minimap lies over the lower right of the map, as an overview does. The first view keeps every room and wing it frames clear of it
// (`overlayRects` in MapView.tsx). After the tour the camera is on the changed door; the two rooms of that door are clear of the minimap,
// and a room farther off may lie under it until the reader pans (taste, not a fault).
for (const size of [{ width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) {
  for (const state of ["the first view", "the changed door after the three steps"]) {
    test(`at ${size.width} x ${size.height}: the minimap covers no room it frames in ${state}`, async ({ page }) => {
      // OPEN at 1280 x 720: the comparison dock makes the map shorter, the minimap rises with its lower edge and covers the room src/orders/checkout.ts.
      // Framing the door again would move the rooms when a comparison starts, which snapshot-comparison 6.1 and compare.spec 6.3 ("rooms unmoved") forbid.
      test.fixme(size.width === 1280 && state !== "the first view", "snapshot-comparison 6.1 keeps the camera when a comparison starts; see docs/acceptance/blind-test-fixes-2026-11-22-r4.md");
      await page.setViewportSize(size);
      await openManor(page);
      await settled(page);
      if (state !== "the first view") await finishTour(page);
      // The camera eases to its place: read the rectangles once the drawn camera has stopped.
      let last = "";
      await expect
        .poll(async () => {
          const now = JSON.stringify((await sceneDebug(page)).fx.camera);
          const still = now === last;
          last = now;
          return still;
        })
        .toBe(true);
      const mini = (await page.locator(".minimap").boundingBox())!;
      const only = state === "the first view" ? null : ["src/notifications/receipt.ts", "src/orders/checkout.ts"];
      const covered = await page.evaluate(
        ({ m, only }) => {
          type Scene = { debug(): { labels: { kind: string; id: string }[] }; screenRectOf(t: { kind: string; id: string }): DOMRect | null };
          const scene = (window as unknown as { __hauntmap: { scene(): Scene } }).__hauntmap.scene();
          const targets = scene
            .debug()
            .labels.filter((l) => (l.kind === "room" || l.kind === "wing") && (only === null || only.includes(l.id)))
            .map((l) => ({ kind: l.kind, id: l.id }));
          return targets
            .filter((t) => {
              const r = scene.screenRectOf(t);
              return r !== null && r.right > m.x && r.left < m.x + m.width && r.bottom > m.y && r.top < m.y + m.height;
            })
            .map((t) => `${t.kind} ${t.id}`);
        },
        { m: mini, only },
      );
      expect(covered).toEqual([]);
    });
  }
}
test("the comparison sentence keeps its arrow (loops 1 → 0) and the page says UTF-8", async ({ page }) => {
  await page.setViewportSize(PHONE_390);
  await openManor(page);
  await settled(page);
  await finishTour(page);
  await expect(page.locator(".comparison-sentence")).toContainText("loops 1 \u2192 0");
  expect(await page.evaluate(() => document.characterSet)).toBe("UTF-8");
});
