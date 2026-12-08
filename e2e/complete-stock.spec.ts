import { expect, test } from "@playwright/test";
import { customer } from "./helpers";
import { addToCart, approveProof, checkout, customerPage, MENU, openAdminOrder, ownerPage, setJastipStatus, uploadProof, skipWa } from "./flows";
import { E2E } from "./env";

const SHORT_ITEM = "Salt Bread Black Sesame";

test("stok kurang → bagi stok → customer lihat Dapat 1 dari 3", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("shortage"));
  await addToCart(page, MENU.slug, SHORT_ITEM);
  const card = page.locator("article").filter({ hasText: SHORT_ITEM }).first();
  await card.getByRole("button", { name: "Tambah", exact: true }).click();
  await card.getByRole("button", { name: "Tambah", exact: true }).click();
  const id = await checkout(page);
  await uploadProof(page);

  const admin = await ownerPage(browser, viewport);
  await approveProof(admin, id);

  await admin.goto(`/admin/shopping/${E2E.batchId}`);
  await admin.getByRole("button", { name: /Mulai belanja/ }).click();
  await admin.getByRole("dialog").getByRole("button", { name: /Ya, mulai/ }).click();
  await skipWa(admin);
  const tick = admin.getByLabel(`Selesai ${SHORT_ITEM}`);
  await expect(tick).toBeAttached({ timeout: 20_000 });
  const row = admin.locator("div").filter({ has: tick }).filter({ has: admin.getByRole("button", { name: /Habis/ }) }).last();
  await row.getByRole("button", { name: /Habis/ }).click();

  const dialog = admin.getByTestId("allocate-dialog");
  await expect(dialog).toContainText(SHORT_ITEM);
  await dialog.locator("#alloc-bought").fill("1");
  const mine = dialog.locator(`[data-order="${id}"]`);
  await expect(mine.locator(`#alloc-${id}`)).toHaveValue("1");
  await expect(mine).toContainText("Kurang 2");
  await expect(mine.getByRole("radio", { name: "Refund" })).toHaveAttribute("aria-checked", "true");
  await admin.getByTestId("allocate-submit").click();
  await expect(dialog).toHaveCount(0, { timeout: 20_000 });
  await skipWa(admin, { optional: true });

  const drawer = await openAdminOrder(admin, id);
  await expect(drawer.getByTestId("shortage-section")).toBeVisible();
  await drawer.getByRole("button", { name: /Kirim info ke customer/ }).click();
  const sheet = admin.getByTestId("wa-sheet");
  await expect(sheet.locator("[data-template=a-shortage]")).toHaveAttribute("aria-checked", "true");
  await expect(sheet.getByTestId("wa-text")).toHaveValue(/dapat 1 dari 3/);
  await admin.keyboard.press("Escape");

  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  await expect(page.getByTestId("item-shortage").first()).toContainText("Dapat 1 dari 3", { timeout: 20_000 });

  await admin.context().close();
  await page.context().close();
});

test("customer tekan Pesanan selesai, admin lihat diselesaikan customer", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("complete"));
  await addToCart(page, MENU.slug, "Salt Bread Original");
  const id = await checkout(page);
  await uploadProof(page);

  const admin = await ownerPage(browser, viewport);
  await approveProof(admin, id);
  await setJastipStatus(admin, id, "ready-to-ship");

  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  const card = page.getByTestId("complete-order");
  await expect(card).toBeVisible({ timeout: 20_000 });
  await card.getByRole("button", { name: /Pesanan selesai/ }).click();
  const modal = page.getByRole("dialog");
  await expect(modal.getByRole("link", { name: /Ada masalah\? Chat admin/ })).toHaveAttribute("href", /wa\.me/);
  await modal.getByRole("button", { name: /Ya, selesai/ }).click();
  await expect(modal.getByRole("button", { name: /Kasih ulasan/ })).toBeVisible({ timeout: 20_000 });

  await page.reload();
  await expect(page.getByTestId("order-status").first()).toHaveText("Selesai", { timeout: 20_000 });
  await expect(page.getByTestId("completed-by")).toContainText("customer");

  const drawer = await openAdminOrder(admin, id);
  await expect(drawer).toContainText(/Diselesaikan customer|diselesaikan customer/i);
  await admin.context().close();
  await page.context().close();
});
