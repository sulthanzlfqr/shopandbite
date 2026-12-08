import { expect, test } from "@playwright/test";
import { customer } from "./helpers";
import { addToCart, approveProof, checkout, customerPage, MENU, openAdminOrder, ownerPage, uploadProof } from "./flows";

test("template WA: konfirmasi customer, sheet Kabari customer langsung terbuka setelah verifikasi, preview bisa diedit, log Dikabari", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("wa-tpl"));
  await addToCart(page, MENU.slug, "Pain au Beef & Cheese");
  const id = await checkout(page);
  await uploadProof(page);
  const confirm = page.getByRole("link", { name: /Konfirmasi pesanan via WhatsApp/ });
  const href = decodeURIComponent((await confirm.getAttribute("href"))!);
  expect(href).toMatch(/^https:\/\/wa\.me\/62\d+\?text=/);
  expect(href).toContain("Aku mau konfirmasi pesanan");
  expect(href).toContain(`*No. pesanan:* ${id}`);
  expect(href).toContain("Pain au Beef & Cheese");
  expect(href).not.toMatch(/\{[a-zA-Z]+\}|undefined/);

  const admin = await ownerPage(browser, viewport);
  await admin.context().route("https://wa.me/**", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "ok" }));
  await approveProof(admin, id, { keepWa: true });
  const sheet = admin.getByTestId("wa-sheet");
  await expect(admin.getByRole("dialog", { name: "Kabari customer" })).toBeVisible({ timeout: 20_000 });
  await expect(admin.getByTestId("wa-skip")).toBeVisible();
  await expect(admin.getByTestId("wa-copy")).toBeVisible();
  await expect(sheet.locator("[data-template=a-payment-verified]")).toHaveAttribute("aria-checked", "true");
  const text = sheet.getByTestId("wa-text");
  await expect(text).toHaveValue(/sudah kami terima dan verifikasi/);
  await expect(text).toHaveValue(/Terima kasih 🙏\nAdmin Shop and Bite$/);
  await text.fill(`${await text.inputValue()}\nCatatan tes E2E`);
  const [popup] = await Promise.all([admin.context().waitForEvent("page"), admin.getByTestId("wa-open").click()]);
  expect(decodeURIComponent(popup.url())).toContain("Catatan tes E2E");
  await popup.close();

  const drawer = await openAdminOrder(admin, id);
  await expect(drawer.getByTestId("wa-last")).toContainText("Dikabari: Pembayaran terverifikasi", { timeout: 20_000 });
  await expect(drawer.getByTestId("unnotified-badge")).toHaveCount(0);
  await expect(drawer.getByTestId("next-step-title")).toHaveText("Mulai belanja");
  await drawer.getByTestId("wa-send").click();
  const options = admin.getByTestId("wa-sheet").getByTestId("wa-template");
  await expect(options.first()).toHaveAttribute("data-template", "a-payment-verified");
  await expect(admin.getByTestId("wa-sheet").locator("[data-template=a-antri-called]")).toHaveCount(0);

  await admin.context().close();
  await page.context().close();
});

test("halaman Template WhatsApp: edit, preview contoh data, simpan, kembalikan ke default", async ({ browser, viewport }) => {
  const admin = await ownerPage(browser, viewport);
  await admin.goto("/admin/whatsapp");
  const card = admin.locator("[data-testid=wa-template-card][data-template=a-shopping-started]");
  await card.getByRole("button", { name: /Mulai belanja/ }).click();
  const area = card.locator("textarea");
  await area.fill("{sapaan} Kak {nama}, pesanan *{orderId}* lagi kami belanjakan sekarang.");
  await expect(card.getByTestId("wa-template-preview")).toContainText("Kak Rina, pesanan *SNB-14-AB12* lagi kami belanjakan sekarang.");
  await expect(card.getByTestId("wa-template-preview")).toContainText("Admin Shop and Bite");
  await admin.getByTestId("wa-templates-save").click();
  await expect(admin.getByTestId("toast")).toContainText("Template WhatsApp disimpan");
  await admin.reload();
  await expect(card).toContainText("Diubah", { timeout: 20_000 });
  await card.getByRole("button", { name: /Mulai belanja/ }).click();
  await card.getByRole("button", { name: /Kembalikan ke default/ }).click();
  await expect(card.locator("textarea")).toHaveValue(/sedang kami belanjakan hari ini/);
  await admin.getByTestId("wa-templates-save").click();
  await expect(admin.getByTestId("toast")).toContainText("Template WhatsApp disimpan");
  await admin.reload();
  await expect(card).toContainText("Default", { timeout: 20_000 });
  await admin.context().close();
});
