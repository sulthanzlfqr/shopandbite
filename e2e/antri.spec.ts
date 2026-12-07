import { expect, test, type Page } from "@playwright/test";
import { customer } from "./helpers";
import { approveProof, customerPage, openAdminOrder, ownerPage, uploadProof } from "./flows";

type Booking = { custom?: { name: string; instagram: string }; preOrder?: string };

function nextDay(iso: string) {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10);
}

async function bookAntri(page: Page, booking: Booking) {
  await page.goto("/jasa-antri");
  const group = page.getByRole("radiogroup", { name: "Tempat antri" });
  await expect(group).toBeVisible({ timeout: 30_000 });
  if (booking.custom) {
    await page.getByTestId("custom-place-option").click();
    await page.locator("#q-custom-name").fill(booking.custom.name);
    await page.locator("#q-custom-ig").fill(`@${booking.custom.instagram}`);
    await expect(page.getByText("Pre-order", { exact: false }).filter({ hasText: /Tambah/ })).toHaveCount(0);
  } else {
    await group.getByRole("radio", { name: /Tji Laki 9/ }).click();
  }
  await page.locator("#q-wa").fill("081234567890");
  const min = await page.locator("#q-date").getAttribute("min");
  await page.locator("#q-date").fill(nextDay(min!));
  await page.locator("#q-time").fill("10:30");
  if (booking.preOrder) {
    const row = page.locator("li").filter({ hasText: booking.preOrder }).first();
    await row.getByRole("button", { name: /Tambah/ }).first().click();
    await expect(page.getByRole("button", { name: `Hapus ${booking.preOrder}` })).toBeVisible();
  }
  const bar = page.locator("[data-mobile-action-bar]");
  const chat = page.getByTestId("chat-admin-button");
  if (await bar.isVisible()) {
    const [b, c] = await Promise.all([bar.boundingBox(), chat.boundingBox()]);
    expect(c!.y + c!.height, "tombol chat admin gak boleh nutup bar Lanjut").toBeLessThanOrEqual(b!.y);
  }
  await page.locator("form button[type=submit]:visible").first().click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: /Kirim pesanan jasa antri/ }).click();
  await page.waitForURL(/\/account\/orders\/[^/?]+/, { timeout: 30_000 });
  return decodeURIComponent(new URL(page.url()).pathname.split("/").pop()!);
}

async function expectQueueStatus(page: Page, id: string, label: string) {
  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  await expect(page.getByTestId("queue-status")).toHaveText(label, { timeout: 20_000 });
}

async function antriAction(admin: Page, id: string, label: string) {
  const drawer = await openAdminOrder(admin, id);
  const controls = drawer.getByTestId("antri-status-controls");
  await expect(controls).toBeVisible();
  await expect(drawer.locator("#os")).toHaveCount(0);
  await controls.getByRole("button", { name: label, exact: true }).click();
  await expect(controls.getByRole("button", { name: label, exact: true })).toHaveCount(0, { timeout: 20_000 });
}

async function runToDone(admin: Page, page: Page, id: string) {
  await expectQueueStatus(page, id, "Menunggu konfirmasi");
  await expect(page.getByTestId("proof-card")).toHaveCount(0);

  const drawer = await openAdminOrder(admin, id);
  await expect(drawer.getByRole("link", { name: /Cetak label/ })).toHaveCount(0);
  await drawer.getByRole("button", { name: /^Terima$/ }).click();
  await expect(drawer.getByRole("button", { name: /^Terima$/ })).toHaveCount(0, { timeout: 20_000 });

  await expectQueueStatus(page, id, "Menunggu pembayaran");
  await expect(page.getByTestId("payment-notice")).toHaveAttribute("data-kind", "pay");
  await uploadProof(page);
  await expect(page.getByTestId("queue-status")).toHaveText("Menunggu pembayaran");
  await expect(page.getByTestId("order-timeline")).toHaveAttribute("data-current", "payment");
  await expect(page.getByTestId("timeline-current")).toHaveCount(1);
  await expect(page.locator("[data-step=payment]")).toContainText("Bukti bayar terkirim, lagi dicek admin.");
  await expect(page.getByTestId("payment-notice")).toHaveAttribute("data-kind", "verifying");

  await approveProof(admin, id);
  await expectQueueStatus(page, id, "Terjadwal");
  await expect(page.getByTestId("proof-card")).toHaveAttribute("data-mode", "verified");
  await expect(page.getByTestId("payment-notice")).not.toHaveAttribute("data-kind", "pay");

  await antriAction(admin, id, "Mulai antri");
  await expectQueueStatus(page, id, "Lagi diantriin");
  await antriAction(admin, id, "Giliran dipanggil");
  await expectQueueStatus(page, id, "Giliran dipanggil");
  await antriAction(admin, id, "Selesai");
  await expectQueueStatus(page, id, "Selesai");

  await admin.goto("/admin/orders");
  const row = admin.locator("tr, li").filter({ hasText: id }).first();
  await expect(row).toContainText("Selesai");
  await expect(row).not.toContainText("Sedang dibelanjakan");
}

test("jasa antri Tji Laki 9 dengan pre-order sampai Selesai", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("antri"));
  const id = await bookAntri(page, { preOrder: "Bolu Pisang Keju" });
  await expect(page.getByText("Bolu Pisang Keju").first()).toBeVisible();
  const admin = await ownerPage(browser, viewport);
  await runToDone(admin, page, id);
  await admin.context().close();
  await page.context().close();
});

test("jasa antri resto custom sampai Selesai, badge Resto custom tampil", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("custom"));
  const id = await bookAntri(page, { custom: { name: "Bakmi Ayam Custom E2E", instagram: "bakmi.e2e" } });
  await expect(page.getByTestId("custom-place-badge")).toBeVisible();
  await expect(page.getByRole("link", { name: "@bakmi.e2e" })).toBeVisible();

  const admin = await ownerPage(browser, viewport);
  const drawer = await openAdminOrder(admin, id);
  await expect(drawer.getByTestId("custom-place-badge")).toBeVisible();
  await expect(drawer).toContainText("Bakmi Ayam Custom E2E");
  await runToDone(admin, page, id);
  await admin.context().close();
  await page.context().close();
});

test("antri hangus → customer minta masuk lagi → admin setujui", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("rejoin"));
  const id = await bookAntri(page, {});
  const admin = await ownerPage(browser, viewport);
  const drawer = await openAdminOrder(admin, id);
  await drawer.getByRole("button", { name: /^Terima$/ }).click();
  await expect(drawer.getByRole("button", { name: /^Terima$/ })).toHaveCount(0, { timeout: 20_000 });
  await expectQueueStatus(page, id, "Menunggu pembayaran");
  await uploadProof(page);
  await approveProof(admin, id);
  await antriAction(admin, id, "Mulai antri");
  admin.once("dialog", (d) => d.accept());
  await antriAction(admin, id, "Hangus");

  await expectQueueStatus(page, id, "Hangus");
  const rejoin = page.getByTestId("rejoin-queue");
  await expect(rejoin).toContainText("Sisa waktu");
  await rejoin.getByRole("button", { name: /masukin lagi/ }).click();
  await expect(page.getByTestId("rejoin-status")).toHaveAttribute("data-status", "pending", { timeout: 20_000 });

  const again = await openAdminOrder(admin, id);
  const request = again.getByTestId("rejoin-request");
  await expect(request).toHaveAttribute("data-status", "pending");
  await request.getByRole("button", { name: /Masukin lagi ke antrian/ }).click();
  await expect(again.getByTestId("rejoin-request")).toHaveAttribute("data-status", "approved", { timeout: 20_000 });

  await expectQueueStatus(page, id, "Lagi diantriin");
  await expect(page.getByText("Masuk antrian lagi").first()).toBeVisible();
  await admin.context().close();
  await page.context().close();
});
