import { expect, test } from "@playwright/test";
import { customer } from "./helpers";
import { addToCart, approveProof, checkout, customerPage, MENU, openAdminOrder, ownerPage, setJastipStatus, stubPrint, uploadProof, waitPrinted, skipWa } from "./flows";
import { E2E } from "./env";

test("batch: menu → ketentuan → checkout → upload → approve → mode belanja → print → selesai → ulasan", async ({ browser, viewport }) => {
  const buyer = customer("batch");
  const page = await customerPage(browser, viewport, buyer);

  await page.goto("/ketentuan");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

  await addToCart(page);
  const id = await checkout(page);
  await uploadProof(page);

  const admin = await ownerPage(browser, viewport);
  await approveProof(admin, id);

  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  await expect(page.getByTestId("proof-card")).toHaveAttribute("data-mode", "verified");
  await expect(page.getByTestId("payment-notice")).toHaveCount(0);

  await admin.goto(`/admin/shopping/${E2E.batchId}`);
  await admin.getByRole("button", { name: /Mulai belanja/ }).click();
  await admin.getByRole("dialog").getByRole("button", { name: /Ya, mulai/ }).click();
  await skipWa(admin);
  const tick = admin.getByLabel(`Selesai ${MENU.product}`);
  await expect(tick).toBeAttached({ timeout: 20_000 });
  await tick.locator("xpath=..").click();
  await admin.getByRole("button", { name: /Selesai belanja/ }).click();
  const confirm = admin.getByRole("dialog").getByRole("button", { name: /Tetap selesai/ });
  await expect(confirm.or(admin.getByText("Belanja selesai"))).toBeVisible({ timeout: 20_000 });
  if (await confirm.isVisible()) await confirm.click();
  await expect(admin.getByText("Belanja selesai")).toBeVisible({ timeout: 20_000 });

  await stubPrint(admin);
  await admin.goto(`/admin/print?order=${encodeURIComponent(id)}`);
  const printButton = admin.getByRole("button", { name: /^Cetak$/ });
  await expect(printButton).toBeEnabled({ timeout: 20_000 });
  await printButton.click();
  await waitPrinted(admin);
  const drawer = await openAdminOrder(admin, id);
  await expect(drawer.getByText("Sudah dicetak").first()).toBeVisible({ timeout: 20_000 });

  await setJastipStatus(admin, id, "completed");

  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  await page.getByRole("button", { name: /Kasih ulasan/ }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("radio", { name: "5 bintang" }).click();
  await form.locator("#review-text").fill("Packing rapi, rotinya masih anget pas nyampe. Mantap!");
  await form.getByRole("button", { name: /Kirim ulasan/ }).click();
  await expect(page.getByText("Makasih udah kasih ulasan buat pesanan ini!")).toBeVisible({ timeout: 20_000 });

  await admin.context().close();
  await page.context().close();
});
