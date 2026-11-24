import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { focusedName, openManor } from "../../e2e/helpers";
import { READY_MANOR_PAIR, waitForStatus, waitForStatusStart } from "./helpers";
import { readFolder } from "../loadFolder";

// Item 2: the routes under Closed loops and Opened loops are buttons. Every case here uses the keyboard only
// (Tab, Enter): no click, no pointer. Runs in the `dev` project.

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "demo-repo");

/** Press Tab until the focused element has this accessible name. */
async function tabTo(page: Page, name: string): Promise<void> {
  for (let presses = 0; presses < 200; presses++) {
    if ((await focusedName(page)) === name) return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`no element named "${name}" received focus`);
}

const route = (...modules: string[]): string => modules.join(" \u2192 ");

test.describe("loop routes are controls (keyboard only)", () => {
  test("a: in the manor comparison, Enter on the closed route shows the earlier src/notifications/receipt.ts line 3, importing ../orders/checkout", async ({ page }) => {
    await openManor(page);
    await tabTo(page, "Compare revisions");
    await page.keyboard.press("Enter");
    await tabTo(page, "Revised manor");
    await page.keyboard.press("Enter");
    await waitForStatus(page, READY_MANOR_PAIR);

    const closed = route("src/notifications/receipt.ts", "src/orders/checkout.ts", "src/payments/charge.ts", "src/notifications/receipt.ts");
    await tabTo(page, closed);
    const panel = page.getByRole("region", { name: "Compare revisions" });
    await expect(panel.getByRole("button", { name: closed })).toHaveAttribute("aria-expanded", "false");
    await page.keyboard.press("Enter");
    await expect(panel.getByRole("button", { name: closed })).toHaveAttribute("aria-expanded", "true");
    expect(await focusedName(page)).toBe(closed);

    const imports = panel.getByRole("list", { name: "Changed imports on this route" });
    await expect(imports.getByRole("button")).toHaveText(["Earlier src/notifications/receipt.ts line 3 imports ../orders/checkout"]);
    // The source of the line, from the earlier version.
    await expect(imports.getByRole("list", { name: "Source lines" }).locator('[aria-current="true"]')).toHaveText('3 import { describeOrder } from "../orders/checkout";');
    // Enter on the route again hides it.
    await page.keyboard.press("Enter");
    await expect(imports).toHaveCount(0);
  });

  test("b: the two version fixture gives loops 1 to 1; the closed route shows the earlier src/payments.ts line 1, the opened route offers the newer src/notices.ts line 1 and src/receipts.ts line 1", async ({ page }) => {
    const body = (folder: string): string => JSON.stringify({ files: readFolder(join(FIXTURE, folder), ".txt").map((f) => ({ path: f.path, text: f.text })) });
    await page.route("**/demo/manor/before/sources.json", (r) => r.fulfill({ status: 200, contentType: "application/json", body: body("second") }));
    await page.route("**/demo/manor/after/sources.json", (r) => r.fulfill({ status: 200, contentType: "application/json", body: body("third") }));
    expect(JSON.parse(readFileSync(join(FIXTURE, "expected.json"), "utf8")).cyclicComponentsAfter).toBe(1);

    await page.goto("/");
    await page.keyboard.press("Tab");
    expect(await focusedName(page)).toBe("Explore the manor");
    await page.keyboard.press("Enter");
    await tabTo(page, "Compare revisions");
    await page.keyboard.press("Enter");
    await tabTo(page, "Revised manor");
    await page.keyboard.press("Enter");
    await waitForStatusStart(page, "Comparison ready: 1 removed, 2 added, 2 changed modules; loops 1 \u2192 1. Showing the newer snapshot.");
    const panel = page.getByRole("region", { name: "Compare revisions" });
    await expect(panel.getByText("Loops under static-value: 1 \u2192 1", { exact: true })).toBeVisible();

    const closed = route("src/orders.ts", "src/payments.ts", "src/orders.ts");
    await tabTo(page, closed);
    await page.keyboard.press("Enter");
    const closedImports = panel.getByRole("list", { name: "Changed imports on this route" });
    await expect(closedImports.getByRole("button")).toHaveText(["Earlier src/payments.ts line 1 imports ./orders"]);
    await expect(closedImports.getByRole("list", { name: "Source lines" }).locator('[aria-current="true"]')).toHaveText('1 import { orderTotal } from "./orders";');

    const opened = route("src/notices.ts", "src/receipts.ts", "src/notices.ts");
    await tabTo(page, opened);
    await page.keyboard.press("Enter");
    await expect(panel.getByRole("button", { name: opened })).toHaveAttribute("aria-expanded", "true");
    const first = "Newer src/notices.ts line 1 imports ./receipts";
    const second = "Newer src/receipts.ts line 1 imports ./notices";
    // Each changed import is its own control: Tab reaches the first, then the second.
    await page.keyboard.press("Tab");
    expect(await focusedName(page)).toBe(first);
    await page.keyboard.press("Tab");
    expect(await focusedName(page)).toBe(second);
    const sources = panel.getByRole("list", { name: "Changed imports on this route" }).last().getByRole("list", { name: "Source lines" }).locator('[aria-current="true"]');
    await expect(sources).toHaveText(['1 import { receipt } from "./receipts";', '1 import { notice } from "./notices";']);
    // Enter on a changed import chooses that change, as the lists of removed and added relations do.
    await page.keyboard.press("Enter");
    await expect(page.getByRole("region", { name: "Selected change" }).getByText("Added in manor/after", { exact: true })).toBeVisible();
  });
});
