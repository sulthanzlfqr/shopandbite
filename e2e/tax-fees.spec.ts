import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { customer } from "./helpers";
import { checkout, customerPage, ownerPage } from "./flows";
import { E2E } from "./env";
import { resyncCatalog } from "./catalog-sync";

const WIDTHS = [360, 390, 430];
const SHOTS = process.env.E2E_SHOTS_DIR;
const RESTO = E2E.taxResto;
const GROUP = E2E.cupGroup;
const ROTI = "Roti Merak Keju";
const TAX_ROW = `PPN 11% (${RESTO.name})`;

function db() {
  const app = getApps().find((a) => a.name === "e2e-tax") ?? initializeApp({ projectId: E2E.projectId }, "e2e-tax");
  return getFirestore(app);
}

async function overflow(page: Page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const out: string[] = [];
    for (const el of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right <= vw + 1 && r.left >= -1) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === "hidden" || cs.display === "none") continue;
      let p = el.parentElement;
      let clipped = false;
      while (p && p !== document.body) {
        if (/(auto|scroll|hidden|clip)/.test(getComputedStyle(p).overflowX)) {
          clipped = true;
          break;
        }
        p = p.parentElement;
      }
      if (!clipped) out.push(`${el.tagName.toLowerCase()}[${(el.textContent ?? "").trim().slice(0, 40)}] ${Math.round(r.left)}..${Math.round(r.right)} / ${vw}`);
    }
    return { scroll: document.documentElement.scrollWidth - vw, offenders: out.slice(0, 8) };
  });
}

async function check(page: Page, name: string, width: number) {
  await page.waitForTimeout(600);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `tax-${name}-${width}.png`), fullPage: true });
  expect.soft(await overflow(page), `${name} @${width}px`).toEqual({ scroll: 0, offenders: [] });
}

async function atWidths(page: Page, name: string, open?: () => Promise<void>) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    if (open) await open();
    await check(page, name, width);
  }
}

test("PPN dan grup biaya jasa bertingkat di kartu menu, cart, checkout, dan detail pesanan", async ({ browser }, info) => {
  test.skip(info.project.name !== "mobile", "cuma dicek di project mobile");
  test.setTimeout(600_000);
  const page = await customerPage(browser, { width: 390, height: 844 }, customer("ppn"));
  await page.goto(`/restaurants/${RESTO.slug}`);
  const card = page.locator("article").filter({ hasText: RESTO.drink }).first();
  await expect(card).toContainText("+PPN 11%", { timeout: 30_000 });
  await expect(card).toContainText(/Biaya jasa Rp\s?15\.000\/cup \(Rp\s?10\.000\/cup mulai 4 cup\)/);
  for (let i = 0; i < 3; i++) await card.getByRole("button", { name: /Tambah/ }).first().click();
  await expect(card.getByRole("button", { name: "Kurangi" })).toBeVisible();
  const roti = page.locator("article").filter({ hasText: ROTI }).first();
  for (let i = 0; i < 3; i++) await roti.getByRole("button", { name: /Tambah/ }).first().click();
  await expect(roti.getByRole("button", { name: "Kurangi" })).toBeVisible();
  await atWidths(page, "resto");

  await page.goto("/cart");
  await expect(page.getByText(TAX_ROW).first()).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(/Tambah 1 cup lagi, biaya jasa jadi Rp\s?10\.000\/cup/).first()).toBeVisible();
  await atWidths(page, "cart");

  await page.goto("/checkout");
  await expect(page.getByText(TAX_ROW).first()).toBeVisible({ timeout: 30_000 });
  await atWidths(page, "checkout");

  await page.setViewportSize({ width: 390, height: 844 });
  const id = await checkout(page);
  const order = (await db().collection("orders").doc(id).get()).data()!;
  expect(order.taxTotal).toBe(21200);
  expect(order.taxes).toEqual([{ restaurantId: RESTO.id, taxRate: 0.11, taxAmount: 21200, pricesIncludeTax: false }]);
  expect(order.items.find((i: { name: string }) => i.name === RESTO.drink)).toMatchObject({ feeGroupId: GROUP.id, feeGroupName: GROUP.name, feeTierMinQty: 1, jastipFee: 15000, qty: 3 });
  expect(order.items.find((i: { name: string }) => i.name === ROTI)).toMatchObject({ jastipFee: 15000, qty: 3 });
  expect(order.subtotal).toBe(87000 + 105000);
  expect(order.total).toBe(87000 + 105000 + 21200 + 45000 + 45000);

  await atWidths(page, "order-detail", async () => {
    await page.goto(`/account/orders/${encodeURIComponent(id)}`);
    await expect(page.getByText(TAX_ROW).first()).toBeVisible({ timeout: 30_000 });
  });

  const admin = await ownerPage(browser, { width: 390, height: 844 });
  await atWidths(admin, "admin-order", async () => {
    await admin.goto(`/admin/orders?open=${encodeURIComponent(id)}`);
    await expect(admin.getByRole("dialog")).toContainText(TAX_ROW, { timeout: 30_000 });
  });
  await admin.context().close();
  await page.context().close();
});

test("override yang menutupi grup terdeteksi di admin, Pakai tarif grup, pratinjau tingkatan, dan kartu menu ikut tier keranjang", async ({ browser }, info) => {
  test.skip(info.project.name !== "mobile", "cuma dicek di project mobile");
  test.setTimeout(300_000);
  const VANILLA = { id: "roti-merak-09", name: "Susu Merak Vanilla" };
  const ref = db().collection("products").doc(VANILLA.id);
  await ref.update({ feeGroupId: GROUP.id, feeOverride: { amount: 15000, unit: "cup" }, jastipFee: 15000, feeUnit: "cup" });
  await resyncCatalog();
  try {
    const admin = await ownerPage(browser, { width: 390, height: 844 });
    await admin.goto(`/admin/menu?restaurant=${RESTO.id}`);
    const warning = admin.getByTestId("fee-override-warning");
    await expect(warning).toContainText("Override menutupi grup biaya jasa", { timeout: 30_000 });
    const card = admin.getByTestId("menu-card").filter({ hasText: VANILLA.name });
    await expect(card.getByTestId("fee-override-shadow")).toBeVisible();
    await card.getByRole("button", { name: "Pakai tarif grup" }).click();
    await expect(warning).toHaveCount(0, { timeout: 30_000 });
    await expect.poll(async () => (await ref.get()).data()?.feeOverride ?? null, { timeout: 30_000 }).toBeNull();

    await admin.goto("/admin/restaurants");
    await admin.locator("article").filter({ hasText: RESTO.name }).getByRole("button", { name: "Edit" }).first().click();
    await expect(admin.getByTestId("fee-tier-preview").first()).toHaveText("Pratinjau: 1–3 cup: Rp15.000/cup, 4+ cup: Rp10.000/cup");
    await admin.context().close();

    const page = await customerPage(browser, { width: 390, height: 844 }, customer("tier"));
    await page.goto(`/restaurants/${RESTO.slug}`);
    const vanilla = page.locator("article").filter({ hasText: VANILLA.name }).first();
    const kopi = page.locator("article").filter({ hasText: RESTO.drink }).first();
    await expect(vanilla.getByTestId("card-fee")).toContainText("mulai 4 cup", { timeout: 30_000 });
    await vanilla.getByRole("button", { name: /Tambah/ }).first().click();
    await vanilla.getByRole("button", { name: "Tambah" }).click();
    await kopi.getByRole("button", { name: /Tambah/ }).first().click();
    await expect(vanilla.getByTestId("card-fee-hint")).toHaveText(/Tambah 1 cup lagi, biaya jasa jadi Rp\s?10\.000\/cup/);
    await kopi.getByRole("button", { name: "Tambah" }).click();
    await expect(vanilla.getByTestId("card-fee")).toContainText(/Biaya jasa Rp\s?10\.000\/cup \(4 cup Cup di keranjang\)/);
    await expect(vanilla.getByTestId("card-fee-hint")).toHaveCount(0);
    await page.goto("/cart");
    await expect(page.getByText(/Cup: 4 cup · biaya jasa Rp\s?10\.000\/cup/).first()).toBeVisible({ timeout: 30_000 });
    await page.context().close();
  } finally {
    await ref.update({ feeGroupId: null, feeOverride: null, jastipFee: 5000, feeUnit: "cup" });
    await resyncCatalog();
  }
});
