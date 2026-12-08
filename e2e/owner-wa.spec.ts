import { expect, test, type Page } from "@playwright/test";
import { customer } from "./helpers";
import { E2E } from "./env";
import { addToCart, approveProof, checkout, customerPage, MENU, openAdminOrder, ownerPage, uploadProof } from "./flows";

async function stubWa(admin: Page) {
  await admin.context().route("https://wa.me/**", (route) => route.fulfill({ status: 200, contentType: "text/plain", body: "ok" }));
}

async function openWa(admin: Page) {
  const [popup] = await Promise.all([admin.context().waitForEvent("page"), admin.getByTestId("wa-open").click()]);
  const url = decodeURIComponent(popup.url());
  await popup.close();
  return url;
}

test("Belum dikabari, tandai manual, Langkah berikutnya, stok habis minta pilihan", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("owner-wa"));
  await addToCart(page, MENU.slug, "Salt Bread Original");
  const id = await checkout(page);
  await uploadProof(page);

  const admin = await ownerPage(browser, viewport);
  await stubWa(admin);
  await approveProof(admin, id);

  await admin.goto("/admin/orders?filter=belum-dikabari");
  const entry = admin.locator(`[data-order="${id}"]:visible`).first();
  await expect(entry).toBeVisible({ timeout: 20_000 });
  await expect(entry.getByTestId("unnotified-badge")).toBeVisible();

  let drawer = await openAdminOrder(admin, id);
  await expect(drawer.getByTestId("next-step")).toHaveAttribute("data-kind", "wa");
  await expect(drawer.getByTestId("phone-call")).toHaveAttribute("href", /^tel:\+62/);
  await expect(drawer.getByTestId("phone-copy")).toBeVisible();
  await drawer.getByTestId("wa-manual").click();
  await expect(drawer.getByTestId("unnotified-badge")).toHaveCount(0, { timeout: 20_000 });
  await expect(drawer.getByTestId("wa-last")).toContainText("Sudah dikabari manual");
  await expect(drawer.getByTestId("next-step-title")).toHaveText("Mulai belanja");

  await drawer.getByTestId("next-step-action").click();
  const sheet = admin.getByTestId("wa-sheet");
  await expect(sheet.locator("[data-template=a-shopping-started]")).toHaveAttribute("aria-checked", "true", { timeout: 20_000 });
  expect(await openWa(admin)).toContain("sedang kami belanjakan");
  await expect(drawer.getByTestId("next-step-title")).toHaveText("Tandai siap diambil", { timeout: 20_000 });

  drawer = await openAdminOrder(admin, id);
  await drawer.getByRole("button", { name: "Tandai habis" }).click();
  await expect(drawer.getByTestId("stock-ask-status")).toHaveText("Belum dikabari");
  await drawer.getByTestId("stock-ask").click();
  await expect(admin.getByTestId("stock-ask-fields")).toBeVisible();
  const sub = admin.getByTestId("stock-sub").first();
  const subName = ((await sub.textContent()) ?? "").split(" · ")[0].replace(/^\W+/, "").trim();
  await sub.click();
  const text = admin.getByTestId("wa-text");
  await expect(text).toHaveValue(/Kakak mau pilih yang mana\?/);
  await expect(text).toHaveValue(new RegExp(`1\\. Ganti varian lain\\n   • ${subName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`));
  await expect(text).toHaveValue(/2\. Refund untuk item tersebut \(Rp/);
  await expect(text).toHaveValue(/kami tunggu sampai \d{2}:\d{2} WIB/);
  await openWa(admin);
  await expect(drawer.getByTestId("stock-ask-status")).toHaveText(/Menunggu jawaban \(sisa 1[45] menit\)/, { timeout: 20_000 });

  await admin.context().close();
  await page.context().close();
});

test("antrean WA massal: 1/2 → jeda → lanjut → selesai", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("owner-bulk"));
  for (const name of ["Salt Bread Original", "Butter Croissant"]) {
    await addToCart(page, MENU.slug, name);
    await checkout(page);
  }
  await page.context().close();
  const admin = await ownerPage(browser, viewport);
  await stubWa(admin);
  await admin.goto("/admin/orders");
  await admin.getByTestId("hide-test").uncheck();
  await admin.getByTestId("toggle-select").click();
  const entries = admin.locator("[data-testid=order-row]:visible, [data-testid=order-card]:visible");
  await expect(entries.nth(1)).toBeVisible({ timeout: 30_000 });
  await entries.nth(0).click();
  await entries.nth(1).click();
  await admin.getByTestId("selection-wa").click();
  await admin.locator("[data-testid=wa-bulk-choice][data-choice=a-payment-reminder]").click();
  await admin.getByTestId("wa-queue-start").click();
  await expect(admin.getByTestId("wa-queue-progress")).toContainText("1/2");
  await openWa(admin);
  await admin.getByTestId("wa-queue-next").click();
  await expect(admin.getByTestId("wa-queue-progress")).toContainText("2/2");
  await admin.getByTestId("wa-queue-pause").click();
  const banner = admin.getByTestId("wa-queue-resume");
  await expect(banner).toContainText("2/2");
  await admin.reload();
  await expect(banner).toContainText("2/2", { timeout: 20_000 });
  await banner.getByRole("button", { name: /Lanjutkan/ }).click();
  await expect(admin.getByTestId("wa-queue-progress")).toContainText("2/2");
  await admin.getByTestId("wa-queue-next").click();
  await expect(admin.getByTestId("wa-queue-done")).toContainText("1 terkirim · 1 dilewati");
  await admin.getByTestId("wa-queue-close").click();
  await expect(banner).toHaveCount(0);
  await admin.context().close();
});

test("Shopping List jadi pusat: kartu grup, antrian hari ini, mode gabungan", async ({ browser, viewport }) => {
  const admin = await ownerPage(browser, viewport);
  await admin.goto("/admin/shopping-list");
  await expect(admin.getByTestId("hub-antri")).toContainText("Antrian hari ini");
  await expect(admin.getByTestId("hub-when").first()).toHaveAttribute("aria-pressed", "true");

  await admin.goto(`/admin/shopping-list?group=${E2E.batchId}`);
  const card = admin.locator(`[data-testid=hub-card][data-key="${E2E.batchId}"]`);
  await expect(card).toBeVisible({ timeout: 20_000 });
  await expect(card.getByTestId("hub-subtitle")).toContainText("order lunas");
  await expect(card.getByTestId("hub-progress")).toHaveText(/\d+\/\d+ item/);
  await card.getByTestId("hub-notify").click();
  await expect(admin.getByTestId("wa-bulk").or(admin.getByTestId("wa-sheet"))).toBeVisible();
  await admin.keyboard.press("Escape");
  await card.getByTestId("hub-open").click();
  await expect(admin).toHaveURL(new RegExp(`/admin/shopping/${E2E.batchId}`));
  await admin.getByTestId("shopping-back").click();
  await expect(admin).toHaveURL(/\/admin\/shopping-list\?group=/);

  await admin.goto("/admin/shopping/hari-ini");
  await expect(admin.getByRole("heading", { level: 1 })).toContainText("Gabungan hari ini", { timeout: 20_000 });
  await admin.context().close();
});
