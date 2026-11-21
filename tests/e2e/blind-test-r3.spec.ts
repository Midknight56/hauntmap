import { expect, test, type Page } from "@playwright/test";
import { openManor, settled } from "./helpers";

const PHONE_360 = { width: 360, height: 640 };
const PHONE_390 = { width: 390, height: 844 };

function step(page: Page, id: string) {
  return page.locator(`[data-step="${id}"]`);
}

test.describe("tour step button states (round 3)", () => {
  test("after a tour step is done its button says Replay rather than Do it, and Skip is removed", async ({
    page,
  }) => {
    await openManor(page);
    await settled(page);

    // Initial state: Step 1 (follow) has Do it and Skip
    const followStep = step(page, "follow");
    await expect(followStep.getByRole("button", { name: "Do it" })).toBeVisible();
    await expect(followStep.getByRole("button", { name: "Skip" })).toBeVisible();

    // Click Do it on step 1
    await followStep.getByRole("button", { name: "Do it" }).click();
    await settled(page);

    // Step 1 is Done: button should say Replay, and Skip should be gone
    await expect(followStep).toContainText("Done");
    await expect(followStep.getByRole("button", { name: "Replay" })).toBeVisible();
    await expect(followStep.getByRole("button", { name: "Do it" })).toHaveCount(0);
    await expect(followStep.getByRole("button", { name: "Skip" })).toHaveCount(0);

    // Step 2 is still To do: it has Do it and Skip
    const loopStep = step(page, "loop");
    await expect(loopStep).toContainText("To do");
    await expect(loopStep.getByRole("button", { name: "Do it" })).toBeVisible();
    await expect(loopStep.getByRole("button", { name: "Skip" })).toBeVisible();

    // Replay on step 1 can be clicked without error
    await followStep.getByRole("button", { name: "Replay" }).click();
    await settled(page);
    await expect(followStep.getByRole("button", { name: "Replay" })).toBeVisible();
  });
});

test.describe("mobile phone legend wrapping (round 3)", () => {
  for (const size of [PHONE_360, PHONE_390]) {
    test(`at ${size.width} x ${size.height}: legend wraps onto more lines and every item is fully on screen`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await openManor(page);
      await settled(page);

      const legend = page.locator(".legend");
      await expect(legend).toBeVisible();

      // Scroll legend into view
      await legend.scrollIntoViewIfNeeded();

      const items = await legend.locator("li").all();
      expect(items.length, "legend has at least 7 items").toBeGreaterThanOrEqual(7);

      const boxes = [];
      for (let i = 0; i < items.length; i++) {
        const item = items[i]!;
        await item.scrollIntoViewIfNeeded();
        await expect(item).toBeVisible();
        await expect(item).toBeInViewport({ ratio: 1 });
        const box = await item.boundingBox();
        expect(box, `legend item ${i} has bounding box`).not.toBeNull();
        boxes.push(box!);

        // Every item must be inside the screen boundaries (16 px margin inside screen edge)
        expect(box!.x, `legend item ${i} left edge >= 16`).toBeGreaterThanOrEqual(16 - 1);
        expect(
          box!.x + box!.width,
          `legend item ${i} right edge <= ${size.width} - 16`,
        ).toBeLessThanOrEqual(size.width - 16 + 1);
      }

      // Check footer paragraph is also fully within screen boundaries
      const footer = legend.locator("p");
      await footer.scrollIntoViewIfNeeded();
      await expect(footer).toBeInViewport({ ratio: 1 });
      const footerBox = await footer.boundingBox();
      expect(footerBox, "legend footer has bounding box").not.toBeNull();
      expect(footerBox!.x, "legend footer left edge >= 16").toBeGreaterThanOrEqual(16 - 1);
      expect(
        footerBox!.x + footerBox!.width,
        `legend footer right edge <= ${size.width} - 16`,
      ).toBeLessThanOrEqual(size.width - 16 + 1);

      // Verify wrapping: the items must span multiple vertical lines
      const yPositions = new Set(boxes.map((b) => Math.round(b.y)));
      expect(yPositions.size, "legend items wrap onto multiple lines").toBeGreaterThan(1);
    });
  }
});

// Observation checks for claims that do not need a product change.
for (const size of [PHONE_360, PHONE_390, { width: 1920, height: 1080 }]) {
  test(`at ${size.width} x ${size.height}: unmatched search and normal viewport layout audit`, async ({ page }) => {
    await page.setViewportSize(size);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openManor(page);
    await settled(page);
    const search = page.getByRole("combobox", { name: "Search modules" });
    for (const query of ["xyz_nonsense_123", "xyz123_nonexistent_room_!@#$"]) {
      await search.fill(query);
      await expect(page.locator(".search-popup")).toContainText(`No module matches "${query}".`);
      await search.press("Enter");
      await expect(page.locator(".search-popup")).toBeVisible();
      await expect(search).toHaveValue(query);
      await search.press("Escape");
      await expect(page.locator(".search-popup")).toHaveCount(0);
      await expect(search).toHaveValue(query);
      await expect(search).toBeFocused();
    }
    await search.fill("");
    const map = page.locator(".view");
    await map.scrollIntoViewIfNeeded();
    const mapBox = await map.boundingBox();
    expect(mapBox!.height).toBeGreaterThanOrEqual(280);
    await page.screenshot({ path: `docs/acceptance/img/r3/map-${size.width}.png`, fullPage: false });

    // Inspect the actual scrolled viewport, rather than the position in a full page image.
    const panel = page.getByRole("region", { name: "Investigation steps" });
    await panel.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `docs/acceptance/img/r3/steps-${size.width}.png`, fullPage: false });
    await step(page, "follow").getByRole("button", { name: "Do it" }).click();
    await settled(page);
    await expect(step(page, "follow")).toHaveAttribute("data-status", "done");
    await expect(step(page, "loop").getByRole("button", { name: "Do it" })).toBeFocused();

    // Phone selection shows the inspector in place of the legend. Clear it through the map.
    await page.getByRole("application", { name: "Haunted map" }).focus();
    await page.getByRole("application", { name: "Haunted map" }).press("Escape");
    const legend = page.locator(".legend");
    for (const item of await legend.locator("li").all()) {
      await item.scrollIntoViewIfNeeded();
      await expect(item).toBeInViewport({ ratio: 1 });
      const visible = await item.evaluate((el) => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return [...range.getClientRects()].every((r) => r.left >= 16 && r.right <= innerWidth - 16);
      });
      expect(visible, "legend text and glyph stay inside screen edges").toBe(true);
    }
    await legend.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `docs/acceptance/img/r3/legend-${size.width}.png`, fullPage: false });
    const overlaps = await page.evaluate(() => {
      const dockEl = document.querySelector(".dock");
      if (!dockEl) return false;
      const dock = dockEl.getBoundingClientRect();
      return [".toolbar-zoom", ".minimap"].some((selector) => {
        const el = document.querySelector(selector);
        // A control that is not on the page at this size cannot be covered.
        if (!el || getComputedStyle(el).display === "none") return false;
        const r = el.getBoundingClientRect();
        return Math.min(r.right, dock.right) > Math.max(r.left, dock.left) && Math.min(r.bottom, dock.bottom) > Math.max(r.top, dock.top);
      });
    });
    expect(overlaps, "dock does not cover map controls in the scrolled viewport").toBe(false);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}
