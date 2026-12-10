import { expect, test, type Page } from "@playwright/test";
import { ownerPage } from "./flows";

async function fullReads(page: Page) {
  await page.goto("/admin/settings");
  const panel = page.getByTestId("system-health");
  await expect(panel.getByTestId("health-snapshot-version")).toHaveText(/versi \d+/, { timeout: 30_000 });
  const text = (await panel.getByTestId("health-full-reads").textContent()) ?? "";
  const n = Number(/^\d+/.exec(text.trim())?.[0]);
  expect(Number.isFinite(n), text).toBe(true);
  return n;
}

test("panel Kesehatan sistem tampil dan halaman admin gak menambah baca penuh katalog", async ({ browser, isMobile }) => {
  test.skip(isMobile, "cukup sekali di desktop");
  const admin = await ownerPage(browser, null);
  const before = await fullReads(admin);
  await expect(admin.getByTestId("health-write-failures")).toHaveText("0");
  for (let round = 0; round < 2; round++) {
    for (const path of ["/admin/dashboard", "/admin/menu", "/admin/restaurants", "/admin/orders", "/admin/batches"]) {
      await admin.goto(path);
      await expect(admin.locator("main")).toBeVisible();
      await admin.waitForTimeout(1000);
    }
  }
  expect(await fullReads(admin)).toBe(before);
  await admin.context().close();
});
