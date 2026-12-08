import { expect, test } from "@playwright/test";
import { customer, pngImage } from "./helpers";
import { addToCart, approveProof, checkout, customerPage, expectImageLoaded, MENU, openAdminOrder, ownerPage, uploadProof, skipWa } from "./flows";
import { E2E } from "./env";

const ITEM = "Double Choco";

test("varian lebih mahal → tagihan kekurangan bayar, struk dan bukti kekurangan bisa dipratinjau admin", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("charge"));
  await addToCart(page, MENU.slug, ITEM);
  const id = await checkout(page);
  await uploadProof(page);

  const admin = await ownerPage(browser, viewport);
  await approveProof(admin, id);

  await admin.goto(`/admin/shopping/${E2E.batchId}`);
  await admin.getByRole("button", { name: /Mulai belanja/ }).click();
  await admin.getByRole("dialog").getByRole("button", { name: /Ya, mulai/ }).click();
  await skipWa(admin);
  const tick = admin.getByLabel(`Selesai ${ITEM}`);
  await expect(tick).toBeAttached({ timeout: 20_000 });
  const row = admin.locator("div").filter({ has: tick }).filter({ has: admin.getByRole("button", { name: /Habis/ }) }).last();
  await row.getByRole("button", { name: /Habis/ }).click();

  const dialog = admin.getByTestId("allocate-dialog");
  await expect(dialog).toContainText(ITEM);
  const mine = dialog.locator(`[data-order="${id}"]`);
  await mine.getByRole("radio", { name: "Ganti varian" }).click();
  const picker = mine.getByLabel("Produk pengganti");
  const option = picker.locator("option").filter({ hasText: MENU.pricier });
  await picker.selectOption((await option.getAttribute("value"))!);
  await expect(mine).toContainText("Lebih mahal");
  await admin.getByTestId("allocate-submit").click();
  await expect(dialog).toHaveCount(0, { timeout: 20_000 });
  await skipWa(admin, { optional: true });

  const restaurantId = "r-roti-macan";
  await admin.locator(`#actual-${restaurantId}`).fill("250000");
  await admin.locator(`#actual-${restaurantId}`).locator("xpath=ancestor::div[contains(@class,'border-t-2')][1]").locator("input[type=file]").setInputFiles({ name: "struk.png", mimeType: "image/png", buffer: pngImage(48, 64, [250, 250, 240]) });
  await admin.getByRole("button", { name: "Simpan" }).first().click();
  await admin.getByRole("button", { name: "Lihat struk" }).first().click({ timeout: 30_000 });
  await expectImageLoaded(admin.getByTestId("receipt-image").first());

  await admin.getByRole("button", { name: /Selesai belanja/ }).click();
  const confirm = admin.getByRole("dialog").getByRole("button", { name: /Tetap selesai/ });
  await expect(confirm.or(admin.getByText("Belanja selesai"))).toBeVisible({ timeout: 20_000 });
  if (await confirm.isVisible()) await confirm.click();

  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  await expect(page.getByText(MENU.pricier).first()).toBeVisible({ timeout: 20_000 });
  const chargeCard = page.getByTestId("charge-proof");
  await expect(chargeCard).toContainText("Kirim bukti kekurangan bayar");
  await chargeCard.locator("input[type=file]").setInputFiles({ name: "kurang.png", mimeType: "image/png", buffer: pngImage(64, 48, [120, 200, 160]) });
  await expect(chargeCard.getByText("Ganti foto")).toBeVisible();
  await chargeCard.getByRole("button", { name: "Kirim bukti bayar" }).click();
  await expect(page.getByTestId("charge-proof-sent")).toContainText("Bukti bayar terkirim · menunggu verifikasi admin", { timeout: 30_000 });
  await expect(page.getByTestId("charge-proof")).toHaveCount(0);

  const drawer = await openAdminOrder(admin, id);
  await expectImageLoaded(drawer.getByTestId("charge-proof-image"));
  await drawer.getByRole("button", { name: /^Setujui$/ }).click();
  await expect(drawer.getByText("Semua beres")).toBeVisible({ timeout: 20_000 });

  await admin.context().close();
  await page.context().close();
});
