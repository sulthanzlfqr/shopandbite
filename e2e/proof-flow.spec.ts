import { expect, test } from "@playwright/test";
import { customer, proofFile } from "./helpers";
import { addToCart, checkout, customerPage } from "./flows";

test("bukti bayar: pengingat, konfirmasi keluar, pilih foto → kirim → terkirim", async ({ browser, viewport }) => {
  const buyer = customer("proof-flow");
  const page = await customerPage(browser, viewport, buyer);

  await addToCart(page);
  const id = await checkout(page);
  await expect(page.getByTestId("proof-reminder-banner")).toHaveCount(0);

  const card = page.getByTestId("proof-card");
  await card.locator("input[type=file]").setInputFiles(proofFile());
  await expect(card.getByTestId("proof-picker")).toHaveAttribute("data-flow", "ready");

  const backMessages: string[] = [];
  page.once("dialog", (d) => {
    backMessages.push(d.message());
    void d.dismiss();
  });
  await page.goBack().catch(() => null);
  await expect.poll(() => backMessages.length).toBe(1);
  expect(backMessages[0]).toBe("Bukti bayar belum terkirim. Yakin mau keluar?");
  await expect(page).toHaveURL(/\/payment\?order=/);
  await expect(card.getByTestId("proof-picker")).toHaveAttribute("data-flow", "ready");

  const messages: string[] = [];
  page.once("dialog", (d) => {
    messages.push(d.message());
    void d.dismiss();
  });
  await page.locator("header a[href='/']").first().click();
  await expect.poll(() => messages.length).toBe(1);
  expect(messages[0]).toBe("Bukti bayar belum terkirim. Yakin mau keluar?");
  await expect(page).toHaveURL(/\/payment\?order=/);
  await expect(card.getByTestId("proof-picker")).toHaveAttribute("data-flow", "ready");

  page.once("dialog", (d) => void d.accept());
  await page.locator("header a[href='/']").first().click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 20_000 });

  const banner = page.getByTestId("proof-reminder-banner");
  await expect(banner).toContainText(`Jangan lupa kirim bukti bayar untuk pesanan #${id}`, { timeout: 20_000 });

  await page.goto("/account/orders");
  await expect(page.getByTestId("proof-reminder-banner")).toHaveCount(0);
  await expect(page.getByTestId("proof-reminder").first()).toContainText(id);

  await page.goto("/");
  await banner.getByRole("link", { name: "Kirim bukti bayar" }).click();
  await page.waitForURL(new RegExp(`/account/orders/${encodeURIComponent(id)}`), { timeout: 20_000 });
  await expect(page.getByTestId("proof-reminder-banner")).toHaveCount(0);
  await expect(page.getByTestId("order-timeline")).toHaveAttribute("data-current", "payment");
  await expect(page.locator("[data-step=payment]")).toContainText("Transfer dan kirim bukti bayar ya.");

  const detailCard = page.getByTestId("proof-card");
  await expect(detailCard).toContainText("Langkah terakhir: kirim bukti bayar");
  await detailCard.locator("input[type=file]").setInputFiles(proofFile());
  await detailCard.getByRole("button", { name: "Kirim bukti bayar" }).click();
  await expect(page.getByTestId("proof-card")).toHaveAttribute("data-mode", "submitted", { timeout: 30_000 });
  await expect(page.getByTestId("proof-card")).toContainText("Bukti bayar terkirim · menunggu verifikasi admin");
  await expect(page.locator("[data-step=payment]")).toContainText("Bukti bayar terkirim, lagi dicek admin.");

  await page.locator("header a[href='/']").first().click();
  await page.waitForURL((url) => url.pathname === "/", { timeout: 20_000 });
  await expect(page.getByTestId("proof-reminder-banner")).toHaveCount(0);

  await page.context().close();
});
