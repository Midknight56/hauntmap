import { expect, test, type Page } from "@playwright/test";
import { openManor, settled } from "./helpers";

const TESTER_DESKTOP = { width: 1440, height: 900 };
const PHONE_360 = { width: 360, height: 640 };
const PHONE_390 = { width: 390, height: 844 };

function step(page: Page, id: string) {
  return page.locator(`[data-step="${id}"]`);
}

test.describe("phone layout after Do it (round 2)", () => {
  for (const size of [PHONE_360, PHONE_390]) {
    test(`at ${size.width} x ${size.height}: map stays usable and Search and Dependency loops remain reachable without More`, async ({
      page,
    }) => {
      await page.setViewportSize(size);
      await openManor(page);
      await settled(page);

      // Click "Do it" on step 1 (Follow a dependency)
      await step(page, "follow").getByRole("button", { name: "Do it" }).click();
      await settled(page);

      // Search and Dependency loops must be visible without opening More
      await expect(page.getByRole("button", { name: "More" })).toHaveAttribute("aria-expanded", "false");
      const search = page.getByRole("combobox", { name: "Search modules" });
      const loopsBtn = page.getByRole("button", { name: "Dependency loops" });
      await expect(search).toBeVisible();
      await expect(loopsBtn).toBeVisible();

      // The map must stay usable, not shrink to a 200px strip
      const mapBox = await page.locator(".view").boundingBox();
      expect(mapBox, "map is rendered").not.toBeNull();
      expect(mapBox!.height, "map height is at least 280 px").toBeGreaterThanOrEqual(280);
    });
  }
});

test.describe("desktop bottom panel and map controls (round 2)", () => {
  test.use({ viewport: TESTER_DESKTOP });

  test("the bottom panel does not cover map controls and legend fits without cropping", async ({ page }) => {
    await openManor(page);
    await settled(page);

    const zoom = page.locator(".toolbar-zoom");
    const dock = page.locator(".dock");
    const minimap = page.locator(".minimap");

    const zBox = await zoom.boundingBox();
    const dBox = await dock.boundingBox();
    const mBox = await minimap.boundingBox();

    expect(zBox, "zoom controls exist").not.toBeNull();
    expect(dBox, "dock exists").not.toBeNull();

    // Bottom panel must not cover map controls (Zoom buttons and Minimap)
    if (zBox && dBox) {
      const overlapY = Math.min(zBox.y + zBox.height, dBox.y + dBox.height) - Math.max(zBox.y, dBox.y);
      const overlapX = Math.min(zBox.x + zBox.width, dBox.x + dBox.width) - Math.max(zBox.x, dBox.x);
      expect(overlapY <= 0 || overlapX <= 0, "dock must not overlap zoom controls").toBe(true);
    }
    if (mBox && dBox) {
      const overlapY = Math.min(mBox.y + mBox.height, dBox.y + dBox.height) - Math.max(mBox.y, dBox.y);
      const overlapX = Math.min(mBox.x + mBox.width, dBox.x + dBox.width) - Math.max(mBox.x, dBox.x);
      expect(overlapY <= 0 || overlapX <= 0, "dock must not overlap minimap").toBe(true);
    }

    // Legend entries must fit within the window height without being cut off
    const legendItems = await page.locator(".legend li").all();
    for (let i = 0; i < legendItems.length; i++) {
      const box = await legendItems[i]!.boundingBox();
      expect(box, `legend item ${i} is drawn`).not.toBeNull();
      expect(
        box!.y + box!.height,
        `legend item ${i} is within the 900 px viewport height`,
      ).toBeLessThanOrEqual(TESTER_DESKTOP.height);
    }

    // Now test comparison view
    await step(page, "compare").getByRole("button", { name: "Do it" }).click();
    await page.waitForSelector(".investigation[data-comparing]");
    await settled(page);

    // Legend entries in comparison must also fit within the window height
    const compareLegendItems = await page.locator(".legend li").all();
    for (let i = 0; i < compareLegendItems.length; i++) {
      const box = await compareLegendItems[i]!.boundingBox();
      expect(box, `comparison legend item ${i} is drawn`).not.toBeNull();
      expect(
        box!.y + box!.height,
        `comparison legend item ${i} is within the 900 px viewport height`,
      ).toBeLessThanOrEqual(TESTER_DESKTOP.height);
    }
  });

  test("an unmatched search query does not show a redundant floating status bar over the map", async ({ page }) => {
    await openManor(page);
    await settled(page);

    const searchInput = page.getByRole("combobox", { name: "Search modules" });
    await searchInput.fill('zz<>"%');
    await settled(page);

    // Search popup shows the no-match message
    await expect(page.locator(".search-popup")).toContainText('No module matches "zz<>"%".');

    // The status region should be mirrored (visually hidden), not a visible floating bar over the map
    const statusRegion = page.locator(".status-region");
    await expect(statusRegion).toHaveAttribute("data-mirrored", "");
  });
});
