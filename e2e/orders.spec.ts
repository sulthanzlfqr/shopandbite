import { expect, test } from "@playwright/test";
import { customer, pngImage } from "./helpers";
import { addToCart, approveProof, checkout, customerPage, expectImageLoaded, MENU, openAdminOrder, ownerPage, uploadProof, skipWa } from "./flows";
import { E2E } from "./env";

test("voucher dipakai di checkout dan kecatat di order", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("voucher"));
  await addToCart(page, MENU.slug, "Cranberry Cheese");
  const id = await checkout(page, { voucher: E2E.voucher });
  await expect(page.getByText(/Rp46\.000/).first()).toBeVisible();

  const admin = await ownerPage(browser, viewport);
  const drawer = await openAdminOrder(admin, id);
  await expect(drawer).toContainText(`Voucher ${E2E.voucher}`);
  await expect(drawer).toContainText("-Rp2.000");
  await admin.context().close();
  await page.context().close();
});

test("batal + refund: customer ajukan, admin setujui, refund ditandai", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("cancel"));
  await addToCart(page, MENU.slug, "Butter Croissant");
  const id = await checkout(page);
  await uploadProof(page);
  const admin = await ownerPage(browser, viewport);
  await approveProof(admin, id);

  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  await page.getByRole("button", { name: /Ajukan pembatalan/ }).click();
  const modal = page.getByRole("dialog");
  await modal.locator("#cancel-reason").fill("Salah pilih menu, maaf ya");
  await modal.getByRole("button", { name: /Ajukan|Kirim/ }).last().click();
  await expect(modal).toHaveCount(0, { timeout: 20_000 });

  const drawer = await openAdminOrder(admin, id);
  await drawer.getByRole("button", { name: /Setujui pembatalan/ }).click();
  await skipWa(admin);
  await expect(drawer.getByText(/Refund pesanan · pending/)).toBeVisible({ timeout: 20_000 });
  await drawer.getByLabel("Catatan refund").fill("Transfer balik BCA");
  await drawer.getByRole("button", { name: /Sudah direfund/ }).click();
  await skipWa(admin);
  await expect(drawer.getByText(/Refund pesanan · sudah direfund/)).toBeVisible({ timeout: 20_000 });

  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  await expect(page.getByTestId("order-status").first()).toHaveText("Dibatalkan");
  await admin.context().close();
  await page.context().close();
});

test("bukti dari WA diupload admin dan pratinjaunya tampil", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("wa"));
  await addToCart(page, MENU.slug, "Pain au Chocolate");
  const id = await checkout(page);

  const admin = await ownerPage(browser, viewport);
  const drawer = await openAdminOrder(admin, id);
  const input = drawer.locator("label").filter({ hasText: "Upload bukti dari WA" }).locator("input[type=file]");
  await input.setInputFiles({ name: "wa.png", mimeType: "image/png", buffer: pngImage(64, 48, [90, 160, 220]) });
  await expectImageLoaded(drawer.getByTestId("proof-image"));
  await drawer.getByRole("button", { name: /Setujui, tandai lunas/ }).click();
  await expect(drawer.getByRole("button", { name: /Setujui, tandai lunas/ })).toHaveCount(0, { timeout: 20_000 });

  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  await expect(page.getByTestId("proof-card")).toHaveAttribute("data-mode", "verified");
  await admin.context().close();
  await page.context().close();
});
