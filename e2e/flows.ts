import { expect, type Browser, type Locator, type Page } from "@playwright/test";
import { loginCustomer, loginOwner, proofFile, type Account } from "./helpers";

export const MENU = { slug: "roti-macan", product: "Parmesan Choco", pricier: "All in Cage", restaurant: "Roti Macan" };

export async function addToCart(page: Page, slug = MENU.slug, product = MENU.product) {
  await page.goto(`/restaurants/${slug}`);
  const card = page.locator("article").filter({ hasText: product }).first();
  await card.getByRole("button", { name: /Tambah/ }).first().click();
  await expect(card.getByRole("button", { name: "Kurangi" })).toBeVisible();
}

export type CheckoutOptions = { type?: "batch" | "dadakan" | "prioritas"; voucher?: string; whatsapp?: string };

export async function checkout(page: Page, opts: CheckoutOptions = {}) {
  await page.goto("/checkout");
  await expect(page.getByRole("heading", { name: "Checkout" })).toBeVisible();
  const wa = page.locator("#wa");
  if (!(await wa.inputValue())) await wa.fill(opts.whatsapp ?? "081234567890");
  await page.getByRole("radio", { name: /Ambil sendiri/ }).click();
  if (opts.type === "dadakan") {
    await page.getByRole("radio", { name: /dadakan/i }).click();
    const date = page.locator("#requested-date");
    const min = await date.getAttribute("min");
    if (min) await date.fill(min);
  }
  if (opts.type === "prioritas") {
    await page.getByRole("radio", { name: /prioritas/i }).click();
    const when = page.locator("#deliver-by");
    const max = await when.getAttribute("max");
    const min = await when.getAttribute("min");
    const target = max ?? min;
    if (target) await when.fill(target);
  }
  if (opts.voucher) {
    await page.locator("#voucher").fill(opts.voucher);
    await page.locator("#voucher").press("Enter");
    await expect(page.getByLabel("Lepas voucher")).toBeVisible();
  }
  await page.locator("form button[type=submit]:visible").first().click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: /Lanjut checkout/ }).click();
  if (!opts.type || opts.type === "batch") {
    await page.waitForURL(/\/payment\?order=/, { timeout: 30_000 });
    return new URL(page.url()).searchParams.get("order")!;
  }
  await page.waitForURL(/\/account\/orders\/[^/?]+/, { timeout: 30_000 });
  return decodeURIComponent(new URL(page.url()).pathname.split("/").pop()!);
}

export async function uploadProof(page: Page) {
  const card = page.getByTestId("proof-card");
  await expect(card).toHaveAttribute("data-mode", "upload");
  await expect(card).toContainText("Langkah terakhir: kirim bukti bayar");
  await expect(card).toContainText("Pesananmu baru diproses setelah bukti bayar dikirim dan diverifikasi admin.");
  const picker = card.getByTestId("proof-picker");
  await expect(picker).toHaveAttribute("data-flow", "choose");
  await expect(card.getByText("Pilih foto bukti bayar")).toBeVisible();
  await card.locator("input[type=file]").setInputFiles(proofFile());
  await expect(picker).toHaveAttribute("data-flow", "ready");
  await expect(card.getByText("Ganti foto")).toBeVisible();
  await card.getByRole("button", { name: "Kirim bukti bayar" }).click();
  await expect(page.getByTestId("proof-card")).toHaveAttribute("data-mode", "submitted", { timeout: 30_000 });
  await expect(page.getByTestId("proof-card")).toContainText("Bukti bayar terkirim · menunggu verifikasi admin");
  await expect(page.getByTestId("proof-sent-at")).toContainText("Dikirim");
  await expect(page.getByTestId("proof-card")).not.toContainText("Langkah terakhir");
}

export async function ownerPage(browser: Browser, viewport: { width: number; height: number } | null) {
  const context = await browser.newContext({ viewport: viewport ?? { width: 1280, height: 900 }, locale: "id-ID", timezoneId: "Asia/Jakarta" });
  const page = await context.newPage();
  await loginOwner(page);
  return page;
}

export async function customerPage(browser: Browser, viewport: { width: number; height: number } | null, account: Account, next = "/account") {
  const context = await browser.newContext({ viewport: viewport ?? { width: 1280, height: 900 }, locale: "id-ID", timezoneId: "Asia/Jakarta" });
  const page = await context.newPage();
  await loginCustomer(page, account, next);
  return page;
}

export async function openAdminOrder(page: Page, id: string) {
  await page.goto(`/admin/orders?open=${encodeURIComponent(id)}`);
  const drawer = page.getByRole("dialog", { name: id, exact: true });
  await expect(drawer).toBeVisible({ timeout: 30_000 });
  await expect(drawer).toContainText(id);
  return drawer;
}

export async function expectImageLoaded(img: Locator) {
  await expect(img).toBeVisible({ timeout: 30_000 });
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0), { timeout: 30_000 }).toBe(true);
}

export async function skipWa(page: Page, opts: { optional?: boolean } = {}) {
  const single = page.getByTestId("wa-sheet");
  const queue = page.getByTestId("wa-queue");
  const any = single.or(queue);
  try {
    await expect(any).toBeVisible({ timeout: opts.optional ? 4_000 : 20_000 });
  } catch (err) {
    if (opts.optional) return false;
    throw err;
  }
  if (await single.isVisible()) await page.getByTestId("wa-skip").click();
  else {
    await page.getByTestId("wa-queue-pause").click();
    const banner = page.getByTestId("wa-queue-resume");
    if (await banner.isVisible()) await banner.getByRole("button", { name: "Hapus" }).click();
  }
  await expect(any).toHaveCount(0);
  return true;
}

export async function approveProof(page: Page, id: string, opts: { keepWa?: boolean } = {}) {
  const drawer = await openAdminOrder(page, id);
  await expectImageLoaded(drawer.getByTestId("proof-image"));
  await drawer.getByRole("button", { name: /Setujui, tandai lunas/ }).click();
  await expect(drawer.getByRole("button", { name: /Setujui, tandai lunas/ })).toHaveCount(0, { timeout: 20_000 });
  if (!opts.keepWa) await skipWa(page);
  return drawer;
}

export async function setJastipStatus(page: Page, id: string, status: string) {
  const drawer = await openAdminOrder(page, id);
  page.once("dialog", (d) => d.accept());
  await drawer.locator("#os").selectOption(status);
  await expect(drawer.locator("#os")).toHaveValue(status, { timeout: 20_000 });
  await skipWa(page, { optional: true });
  return drawer;
}

export async function stubPrint(page: Page) {
  await page.addInitScript(() => {
    window.print = () => {
      (window as unknown as { __printed?: boolean }).__printed = true;
    };
  });
}

export async function waitPrinted(page: Page) {
  await page.waitForFunction(() => (window as unknown as { __printed?: boolean }).__printed === true, undefined, { timeout: 20_000 });
}
