import { expect, test, type Page } from "@playwright/test";
import { customer } from "./helpers";
import { addToCart, approveProof, checkout, customerPage, openAdminOrder, ownerPage, uploadProof } from "./flows";

async function orderPage(page: Page, id: string) {
  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  await expect(page.getByRole("heading", { name: id })).toBeVisible({ timeout: 20_000 });
}

for (const type of ["dadakan", "prioritas"] as const) {
  test(`order ${type}: konfirmasi admin → bayar → verifikasi, banner dan kartu bukti sesuai status`, async ({ browser, viewport }) => {
    const page = await customerPage(browser, viewport, customer(type));
    await addToCart(page);
    const id = await checkout(page, { type });

    await orderPage(page, id);
    await expect(page.getByTestId("order-status").first()).toHaveText("Menunggu konfirmasi");
    await expect(page.getByTestId("payment-notice")).toHaveCount(0);
    await expect(page.getByTestId("proof-card")).toHaveCount(0);

    const admin = await ownerPage(browser, viewport);
    const drawer = await openAdminOrder(admin, id);
    await drawer.getByRole("button", { name: /^Terima$/ }).click();
    await expect(drawer.getByRole("button", { name: /^Terima$/ })).toHaveCount(0, { timeout: 20_000 });

    await orderPage(page, id);
    await expect(page.getByTestId("payment-notice")).toHaveAttribute("data-kind", "pay");
    await uploadProof(page);
    await expect(page.getByTestId("payment-notice")).toHaveAttribute("data-kind", "verifying");

    await approveProof(admin, id);
    await orderPage(page, id);
    await expect(page.getByTestId("proof-card")).toHaveAttribute("data-mode", "verified");
    await expect(page.getByTestId("proof-card")).toContainText("Pembayaran terverifikasi");
    await expect(page.getByTestId("payment-notice")).not.toHaveAttribute("data-kind", "pay");

    await admin.context().close();
    await page.context().close();
  });
}
