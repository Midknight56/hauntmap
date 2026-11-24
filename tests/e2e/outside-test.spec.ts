import { expect, test, type Page } from "@playwright/test";
import { openManor, settled } from "./helpers";

const PHONE = { width: 360, height: 640 };

async function openAnnex(page: Page): Promise<void> {
  await page.goto("/");
  await page.getByRole("button", { name: "Explore the annex" }).click();
  await expect(page.getByRole("combobox", { name: "Search modules" })).toBeVisible();
  await settled(page);
}

async function searchAndPick(page: Page, text: string): Promise<void> {
  const box = page.getByRole("combobox", { name: "Search modules" });
  await box.fill(text);
  await box.press("ArrowDown");
  await box.press("Enter");
}

/** True when the box of the element is inside the viewport, at least in part, and the element is not hidden. */
async function inView(page: Page, name: string | RegExp, role: "button" = "button"): Promise<boolean> {
  const target = page.getByRole(role, { name }).first();
  if ((await target.count()) === 0 || !(await target.isVisible())) return false;
  const box = await target.boundingBox();
  const viewport = page.viewportSize();
  if (box === null || viewport === null) return false;
  return box.y + box.height > 0 && box.y < viewport.height && box.x + box.width > 0 && box.x < viewport.width;
}

test.describe("bug 3: phone panels while a file is selected", () => {
  test("bug 3: at 360 x 640 Who imports this? and Dependency loops show their results and Tab reaches them", async ({ page }) => {
    await page.setViewportSize(PHONE);
    await openAnnex(page);
    await searchAndPick(page, "account");
    await expect(page.getByRole("complementary", { name: "Inspector" })).toBeVisible();

    await page.getByRole("button", { name: "Who imports this?" }).click();
    // The panel is computed and in the page; the phone layout must not hide it.
    await expect(page.locator(".who-panel")).toHaveCount(1);
    const heading = page.getByRole("heading", { name: /^Who imports models\/account\.js/ });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
    const direct = page.getByRole("list", { name: /^Direct importers \(2\)$/ }).getByRole("button");
    const indirect = page.getByRole("list", { name: /^Indirect \(2\)$/ }).getByRole("button");
    await expect(direct).toHaveCount(2);
    await expect(indirect).toHaveCount(2);
    for (const button of [direct.first(), direct.nth(1)]) await expect(button).toBeVisible();
    // The next Tab reaches the first importer, and it is on the screen.
    await page.keyboard.press("Tab");
    await expect(direct.first()).toBeFocused();
    await expect(direct.first()).toBeInViewport();
    await page.keyboard.press("Tab");
    await expect(direct.nth(1)).toBeFocused();
    await expect(direct.nth(1)).toBeInViewport();
    expect(await inView(page, /steps?$/)).toBe(true);

    await page.getByRole("button", { name: "Dependency loops" }).click();
    const loopsHeading = page.getByRole("heading", { name: /^Dependency loops/ });
    await expect(loopsHeading).toBeVisible();
    await expect(loopsHeading).toBeFocused();
    const loops = page.getByRole("list", { name: "Loops" }).getByRole("button");
    await expect(loops).toHaveCount(3);
    await page.keyboard.press("Tab");
    await expect(loops.first()).toBeFocused();
    await expect(loops.first()).toBeInViewport();
    for (let i = 0; i < 3; i++) await expect(loops.nth(i)).toBeVisible();
  });
});

async function evidenceButtonsObscured(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const wings = [...document.querySelectorAll<HTMLElement>(".evidence-view button")].filter((b) => /\u00b7 \d+ modules?$/.test(b.textContent ?? ""));
    if (wings.length < 4) return [`only ${wings.length} wing buttons`];
    const out: string[] = [];
    // The wing buttons the report found under the popup: `<wing> · <n> modules`.
    for (const button of document.querySelectorAll<HTMLElement>(".evidence-view button")) {
      if (!/\u00b7 \d+ modules?$/.test(button.textContent ?? "")) continue;
      const r = button.getBoundingClientRect();
      if (r.width === 0 || r.bottom < 0 || r.top > window.innerHeight) continue;
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      if (hit !== null && hit !== button && !button.contains(hit)) out.push(`${(button.textContent ?? "").slice(0, 30)} under ${hit.className || hit.tagName}`);
    }
    return out;
  });
}

test.describe("bug 8: search results close when the visitor leaves search", () => {
  test("bug 8: switching to Evidence closes the results and no wing button is covered", async ({ page }) => {
    await openManor(page);
    const box = page.getByRole("combobox", { name: "Search modules" });
    await box.fill("src");
    await expect(page.getByRole("listbox", { name: "Matching modules" })).toBeVisible();
    await page.getByRole("tab", { name: "Evidence" }).click();
    await expect(page.getByRole("listbox", { name: "Matching modules" })).toHaveCount(0);
    await expect(page.locator(".search-popup")).toHaveCount(0);
    expect(await evidenceButtonsObscured(page)).toEqual([]);
    await page.getByRole("tab", { name: "Map" }).click();
    await expect(page.locator(".search-popup")).toHaveCount(0);
  });

  test("bug 8: with the results open in Evidence, Tab to Relation preset closes them, and Escape in the search closes them", async ({ page }) => {
    await openManor(page);
    await page.getByRole("tab", { name: "Evidence" }).click();
    const box = page.getByRole("combobox", { name: "Search modules" });
    await box.fill("src");
    await expect(page.locator(".search-popup")).toBeVisible();
    await box.press("Escape");
    await expect(page.locator(".search-popup")).toHaveCount(0);
    await box.press("ArrowDown");
    await expect(page.locator(".search-popup")).toBeVisible();
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      if ((await page.evaluate(() => document.activeElement?.getAttribute("aria-label") ?? "")) === "Relation preset") break;
    }
    await expect(page.getByLabel("Relation preset")).toBeFocused();
    await expect(page.locator(".search-popup")).toHaveCount(0);
    await page.keyboard.press("Escape");
    expect(await evidenceButtonsObscured(page)).toEqual([]);
  });
});

test.describe("bug 9: the active match is in view", () => {
  test("bug 9: Up from no selection goes to the last match and shows it; Down, Home and End keep the active match in the list box", async ({ page }) => {
    await openManor(page);
    const box = page.getByRole("combobox", { name: "Search modules" });
    await box.fill("src");
    const popup = page.locator(".search-popup");
    await expect(popup).toBeVisible();
    const inside = async (): Promise<boolean> =>
      page.evaluate(() => {
        const popup = document.querySelector(".search-popup") as HTMLElement;
        const active = document.querySelector('[role="option"][aria-selected="true"]') as HTMLElement | null;
        if (active === null) return false;
        const a = active.getBoundingClientRect();
        const p = popup.getBoundingClientRect();
        return a.top >= p.top - 0.5 && a.bottom <= p.bottom + 0.5;
      });
    await box.press("ArrowUp");
    const options = page.getByRole("listbox", { name: "Matching modules" }).getByRole("option");
    const last = (await options.count()) - 1;
    await expect(options.nth(last)).toHaveAttribute("aria-selected", "true");
    expect(last).toBeGreaterThan(10);
    expect(await inside()).toBe(true);
    for (let i = 0; i < 5; i++) {
      await box.press("ArrowUp");
      expect(await inside()).toBe(true);
    }
    for (let i = 0; i < last; i++) await box.press("ArrowDown");
    expect(await inside()).toBe(true);
    await expect(options.nth(last)).toHaveAttribute("aria-selected", "true");
    await box.press("Home");
    await expect(options.nth(0)).toHaveAttribute("aria-selected", "true");
    expect(await inside()).toBe(true);
    await box.press("End");
    await expect(options.nth(last)).toHaveAttribute("aria-selected", "true");
    expect(await inside()).toBe(true);
  });
});
