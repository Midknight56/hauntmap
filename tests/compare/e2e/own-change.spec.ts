import { expect, test, type Page } from "@playwright/test";
import { openManor } from "../../e2e/helpers";
import { roomRects, waitForStatusStart } from "./helpers";

// The review of HauntMap's own change, in a fresh browser with every request outside the app's own origin blocked.
// Both sides are bundled files under /demo/own, so the page needs nothing else. Runs in the `dev` project.

const BUTTON = "Review HauntMap's own change";
const CONTROL = "src/features/compare/CompareControl.tsx";
const REGISTER = "src/features/compare/register.ts";
const INDEX = "src/scene/compare/index.ts";
const VIEW = "src/scene/compare/view.ts";

interface Traffic {
  outside: string[];
  own: string[];
}

/** Block every request whose origin is not the app's own, and record what was tried. */
async function blockOutside(page: Page): Promise<Traffic> {
  const traffic: Traffic = { outside: [], own: [] };
  const origin = new URL(String(test.info().project.use.baseURL)).origin;
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (url.startsWith("data:") || url.startsWith("blob:") || new URL(url).origin === origin) {
      traffic.own.push(url);
      return route.continue();
    }
    traffic.outside.push(url);
    return route.abort();
  });
  return traffic;
}

async function readyLoops(page: Page): Promise<string> {
  await waitForStatusStart(page, "Comparison ready: ", 60_000);
  return (await page.locator(".comparison-dock .count-loops").textContent()) ?? "";
}

async function mapBox(page: Page): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await page.locator(".map-wrapper").boundingBox();
  if (box === null) throw new Error("no map wrapper");
  return box;
}

test.describe("review of HauntMap's own change", () => {
  test("opens from the landing page with no outside request, shows loops 0 to 2, and both loops have their evidence trails", async ({ page }) => {
    const traffic = await blockOutside(page);
    await page.goto("/");
    await page.getByRole("button", { name: BUTTON }).click();
    expect(await readyLoops(page)).toBe("0 \u2192 2");
    await expect(page.locator(".comparison-sentence")).toContainText("loops 0 \u2192 2");
    await expect(page.locator(".comparison-sentence")).toContainText("Showing the newer snapshot.");

    await page.getByRole("button", { name: "Dependency loops" }).click();
    const loops = page.getByRole("region", { name: /^Dependency loops/ });
    await expect(loops.getByRole("listitem")).toHaveCount(2);
    const trail = page.getByRole("region", { name: "Evidence trail" });

    await loops.getByRole("button", { name: `2 modules: ${CONTROL}, ${REGISTER}` }).click();
    await expect(trail.getByRole("button")).toHaveText([`Step 1: ${CONTROL} imports ${REGISTER} (line 4)`, `Step 2: ${REGISTER} imports ${CONTROL} (line 1)`]);

    await loops.getByRole("button", { name: `2 modules: ${INDEX}, ${VIEW}` }).click();
    await expect(trail.getByRole("button")).toHaveText([`Step 1: ${INDEX} imports ${VIEW} (line 58)`, `Step 2: ${VIEW} imports ${INDEX} (line 3)`]);

    expect(traffic.outside).toEqual([]);
    expect(traffic.own.some((url) => url.endsWith("/demo/own/before/sources.json"))).toBe(true);
    expect(traffic.own.some((url) => url.endsWith("/demo/own/after/sources.json"))).toBe(true);
  });

  test("the first view is focused on the two files of the first new loop", async ({ page }) => {
    await blockOutside(page);
    await page.goto("/");
    await page.getByRole("button", { name: BUTTON }).click();
    await readyLoops(page);
    await expect
      .poll(
        async () => {
          const box = await mapBox(page);
          const rects = await roomRects(page, [CONTROL, REGISTER]);
          return [CONTROL, REGISTER].every((id) => {
            const r = rects[id];
            return r !== null && r !== undefined && r.x >= box.x && r.y >= box.y && r.x + r.width <= box.x + box.width && r.y + r.height <= box.y + box.height && r.width >= 32;
          });
        },
        { timeout: 20_000, message: "both rooms of the first new loop are fully in view and at least 32 px wide" },
      )
      .toBe(true);
  });

  test("the Compare revisions menu opens the same review from an open investigation", async ({ page }) => {
    const traffic = await blockOutside(page);
    await openManor(page);
    await page.getByRole("button", { name: "Compare revisions" }).click();
    const panel = page.getByRole("region", { name: "Compare revisions" });
    await expect(panel.getByRole("button", { name: BUTTON })).toBeVisible();
    await panel.getByRole("button", { name: BUTTON }).click();
    expect(await readyLoops(page)).toBe("0 \u2192 2");
    await expect(page.locator(".comparison-sentence")).toContainText("loops 0 \u2192 2");
    expect(traffic.outside).toEqual([]);
  });
});
