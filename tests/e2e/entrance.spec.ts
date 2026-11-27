import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Page } from "@playwright/test";
import { expected, inspectorHeading, openManor, storeAction, tabTo } from "./helpers";

// Spec public-entrance, requirements 2, 3.2 and 4.2. The seven rows come from public/demo/manor/before/expected.json,
// the line text from sources.json.

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const manor = expected();

function sourceOf(path: string): string {
  const sources = JSON.parse(readFileSync(join(REPO, "public", "demo", "manor", "before", "sources.json"), "utf8")) as { files: { path: string; text: string }[] };
  const file = sources.files.find((f) => f.path === path);
  if (file === undefined) throw new Error(`no source for ${path}`);
  return file.text;
}

const inspector = (page: Page) => page.getByRole("complementary", { name: "Inspector" });

/** The imports of expected.json that cross into src/config from outside, split by target. Written from the oracle, not from the rule. */
function configRows() {
  const outside = manor.imports
    .filter((r) => r.resolution === "local" && r.to !== null && r.to.startsWith("src/config/") && !r.from.startsWith("src/config/"))
    .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : a.line - b.line));
  return { around: outside.filter((r) => r.to !== "src/config/index.ts"), use: outside.filter((r) => r.to === "src/config/index.ts") };
}

test.describe("entrance section of the wing panel", () => {
  test("select the config wing, see 6 and 1, open the gateway row with the keyboard and see its source line", async ({ page }) => {
    const rows = configRows();
    expect([rows.around.length, rows.use.length]).toEqual([6, 1]);

    await openManor(page);
    await page.getByRole("tab", { name: "Evidence" }).click();
    await page.getByRole("button", { name: `src/config \u00B7 ${manor.wings["src/config"]} modules` }).click();
    await expect(inspectorHeading(page)).toHaveText("src/config");
    await expect(inspector(page).getByRole("heading", { level: 3, name: "Entrance" })).toBeVisible();
    await expect(inspector(page).getByRole("heading", { level: 4, name: "Go around the entrance (6)" })).toBeVisible();
    await expect(inspector(page).getByRole("heading", { level: 4, name: "Use the entrance (1)" })).toBeVisible();

    // Seven rows are more than six, so they start behind the button.
    await expect(inspector(page).getByRole("button", { name: /^src\/payments\/gateway\.ts:1 imports/ })).toHaveCount(0);

    // Keyboard only from here: start at the inspector heading, press Tab to the button, then to the row.
    await inspectorHeading(page).focus();
    await tabTo(page, "Show the 7 imports");
    await page.keyboard.press("Enter");
    await expect(inspector(page).getByRole("button", { name: "Hide the 7 imports" })).toHaveAttribute("aria-expanded", "true");
    const around = inspector(page).getByRole("list", { name: "Go around the entrance (6)" });
    expect(await around.getByRole("button").allTextContents()).toEqual(rows.around.map((r) => `${r.from}:${r.line} imports ${r.to?.slice("src/config/".length)}`));
    await expect(inspector(page).getByRole("list", { name: "Use the entrance (1)" }).getByRole("button")).toHaveText("src/shared/logger.ts:1 imports index.ts");

    await tabTo(page, "src/payments/gateway.ts:1 imports env.ts");
    await page.keyboard.press("Enter");

    await expect(inspectorHeading(page)).toHaveText("src/payments/gateway.ts imports src/config/env.ts");
    const excerpt = inspector(page).getByRole("region", { name: "Source excerpt" });
    const first = sourceOf("src/payments/gateway.ts").split(/\r?\n/)[0];
    await expect(excerpt.locator('li[aria-current="true"]')).toHaveText(`1 ${first}`);
  });

  test("a wing with no index file shows no Entrance section", async ({ page }) => {
    await openManor(page);
    await page.getByRole("tab", { name: "Evidence" }).click();
    await page.getByRole("button", { name: `src/orders \u00B7 ${manor.wings["src/orders"]} modules` }).click();
    await expect(inspectorHeading(page)).toHaveText("src/orders");
    await expect(inspector(page).getByText(`Modules: ${manor.wings["src/orders"]}`)).toBeVisible();
    await expect(inspector(page).getByRole("heading", { name: "Entrance" })).toHaveCount(0);
  });

  for (const size of [
    { name: "phone", width: 360, height: 640 },
    { name: "desktop", width: 1920, height: 1080 },
  ] as const) {
    test(`spacing and text size of the section at ${size.width} x ${size.height}`, async ({ page }) => {
      await page.setViewportSize({ width: size.width, height: size.height });
      await openManor(page);
      await storeAction(page, "select", { kind: "wing", wing: "src/config" }, { from: "dom" });
      const section = inspector(page).getByRole("region", { name: "Entrance" });
      await expect(section).toBeVisible();
      await section.getByRole("button", { name: "Show the 7 imports" }).click();
      await expect(section.getByRole("button")).toHaveCount(8);

      const found = await section.evaluate((root) => {
        const vw = window.innerWidth;
        const buttons = [...root.querySelectorAll("button")].map((b) => {
          const r = b.getBoundingClientRect();
          return { name: (b.textContent ?? "").trim(), top: r.top + window.scrollY, bottom: r.bottom + window.scrollY, left: r.left, right: r.right, height: r.height, clipped: b.scrollWidth > b.clientWidth + 1 };
        });
        const small: string[] = [];
        for (const el of [root, ...root.querySelectorAll("*")]) {
          const own = [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== "");
          if (own && parseFloat(getComputedStyle(el).fontSize) < 12) small.push(el.tagName);
        }
        return { vw, buttons, small, scrollsSideways: document.documentElement.scrollWidth > vw, animations: root.getAnimations({ subtree: true }).length };
      });

      expect(found.small).toEqual([]);
      expect(found.scrollsSideways).toBe(false);
      expect(found.animations).toBe(0);
      const sorted = [...found.buttons].sort((a, b) => a.top - b.top);
      for (const [i, b] of sorted.entries()) {
        expect(b.height, b.name).toBeGreaterThanOrEqual(43.5);
        expect(b.clipped, b.name).toBe(false);
        if (size.width <= 720) {
          expect(b.left, `${b.name} from the left edge`).toBeGreaterThanOrEqual(15.5);
          expect(found.vw - b.right, `${b.name} from the right edge`).toBeGreaterThanOrEqual(15.5);
        }
        const next = sorted[i + 1];
        if (next !== undefined) expect(next.top - b.bottom, `${b.name} to ${next.name}`).toBeGreaterThanOrEqual(11.5);
      }
    });
  }
});
