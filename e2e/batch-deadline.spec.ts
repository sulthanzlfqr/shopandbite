import { expect, test, type Page } from "@playwright/test";
import { customer } from "./helpers";
import { addToCart, checkout, customerPage, ownerPage } from "./flows";

function localIso(ms: number) {
  return new Date(ms + 7 * 3600_000).toISOString().slice(0, 16);
}

async function setDeadline(admin: Page, value: string) {
  await admin.goto("/admin/batches");
  await admin.getByRole("button", { name: "Edit" }).first().click();
  const dialog = admin.getByRole("dialog");
  const input = dialog.locator("#bf-deadline");
  const before = await input.inputValue();
  await input.fill(value);
  await dialog.getByRole("button", { name: "Simpan batch" }).click();
  await expect(dialog).toHaveCount(0, { timeout: 20_000 });
  return before;
}

test("batch lewat deadline tapi masih open tetap bisa diikuti, label biaya jasa", async ({ browser, viewport }) => {
  const admin = await ownerPage(browser, viewport);
  const original = await setDeadline(admin, localIso(Date.now() - 86400_000));
  try {
    const page = await customerPage(browser, viewport, customer("telat"));
    await page.goto("/");
    const note = page.getByTestId("batch-deadline").first();
    await expect(note).toHaveAttribute("data-kind", "after", { timeout: 30_000 });
    await expect(note).toContainText("Masih bisa ikut batch ini");
    await expect(page.getByText("Yah, batch ini udah tutup")).toHaveCount(0);

    await addToCart(page);
    const id = await checkout(page);
    expect(id).toMatch(/^SNB-/);
    await expect(page.getByText("Biaya jasa").first()).toBeVisible();
    expect(await page.locator("body").innerText()).not.toMatch(/fee jastip/i);
    await page.context().close();
  } finally {
    await setDeadline(admin, original);
    await admin.context().close();
  }
});
