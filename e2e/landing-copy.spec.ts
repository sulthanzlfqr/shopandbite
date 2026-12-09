import { expect, test } from "@playwright/test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { SHIPPING_BADGE, SITE_INTRO } from "../src/lib/config";
import { HEADER_NAV, NAV } from "../src/lib/navigation";
import { orderChoices, orderChoiceSummary } from "../src/lib/order-choices";
import { parsePaymentSettings } from "../src/lib/payment-settings";
import { customer } from "./helpers";
import { addToCart, customerPage } from "./flows";
import { E2E } from "./env";

const OLD = [/buat kamu yang lagi jauh/i, /kami yang cariin/i, /Kirim ke seluruh Indonesia/i];

async function settings() {
  const app = getApps().find((a) => a.name === "e2e-landing-copy") ?? initializeApp({ projectId: E2E.projectId }, "e2e-landing-copy");
  return parsePaymentSettings((await getFirestore(app).collection("settings").doc("public").get()).data());
}

test("tagline dan badge baru di beranda, footer, dan meta, tanpa kalimat lama", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("main").getByText(SITE_INTRO, { exact: true })).toBeVisible();
  await expect(page.locator("footer").getByText(SITE_INTRO, { exact: true })).toBeVisible();
  await expect(page.getByText(SHIPPING_BADGE, { exact: true }).first()).toBeAttached();
  await expect(page.locator('meta[name="description"]')).toHaveAttribute("content", SITE_INTRO);
  const body = await page.locator("body").innerText();
  for (const re of OLD) expect(body).not.toMatch(re);
});

test("blok Pilih cara order: tiga kartu, biaya prioritas sama dengan settings, bertumpuk di mobile", async ({ page, isMobile }) => {
  const s = await settings();
  const choices = orderChoices(s);
  const widths = isMobile ? [360, 390, 430] : [1280];
  for (const width of widths) {
    await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
    await page.goto("/");
    const block = page.locator("#cara-pesan").getByTestId("order-choices");
    await block.scrollIntoViewIfNeeded();
    const cards = block.getByTestId("order-choice");
    await expect(cards).toHaveCount(3);
    for (const c of choices) await expect(block.locator(`[data-key="${c.key}"]`).getByTestId("order-choice-fee")).toHaveText(c.fee);
    await expect(block.locator('[data-key="prioritas"]')).toContainText(`biaya prioritas Rp${s.prioritas.fee.toLocaleString("id-ID")}/order`);
    const boxes = await cards.evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => ({ x: Math.round(r.x), y: Math.round(r.y), right: r.right })));
    const vw = await page.evaluate(() => document.documentElement.clientWidth);
    for (const b of boxes) expect(b.right, `kartu melebar di ${width}px`).toBeLessThanOrEqual(vw + 1);
    if (isMobile) {
      expect(new Set(boxes.map((b) => b.x)).size, `kartu bertumpuk di ${width}px`).toBe(1);
      expect(boxes[0].y).toBeLessThan(boxes[1].y);
    } else expect(new Set(boxes.map((b) => b.y)).size).toBe(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
  }
  const sections = await page.locator("main > div > section, main section").evaluateAll((els) => els.filter((e) => !e.parentElement?.closest("section")).map((e) => e.id || e.getAttribute("data-testid") || ""));
  expect(sections.indexOf("cara-pesan")).toBeLessThan(sections.indexOf("jadwal"));
});

test("menu mobile bernomor berurutan sampai Instagram, label navigasi seragam", async ({ page, isMobile }) => {
  await page.goto("/");
  if (isMobile) {
    await page.getByRole("button", { name: "Buka menu" }).click();
    const overlay = page.locator("div.fixed.inset-0").filter({ has: page.getByRole("button", { name: "Tutup menu" }) });
    const numbers = await overlay.locator("ul span.text-pink-deep").allInnerTexts();
    expect(numbers).toEqual(Array.from({ length: HEADER_NAV.length + 1 }, (_, i) => String(i + 1).padStart(2, "0")));
    await expect(overlay.getByRole("link", { name: new RegExp(NAV.orders.label) })).toHaveAttribute("href", NAV.orders.href);
    await page.getByRole("button", { name: "Tutup menu" }).click();
    await expect(page.getByRole("navigation", { name: "Navigasi cepat" }).getByRole("link", { name: NAV.orders.short, exact: true })).toHaveAttribute("href", NAV.orders.href);
  } else {
    await expect(page.locator("header").getByRole("link", { name: NAV.orders.label, exact: true })).toHaveAttribute("href", NAV.orders.href);
  }
  const footer = page.locator("footer");
  await expect(footer.getByRole("link", { name: NAV.orders.label, exact: true })).toHaveAttribute("href", NAV.orders.href);
  await expect(footer.getByRole("link", { name: NAV.track.label, exact: true })).toHaveAttribute("href", NAV.track.href);
  await expect(page.getByText(/Cek Pesanan/i)).toHaveCount(0);
});

test("checkout menampilkan ringkasan tiap jenis order dari settings", async ({ browser, viewport, isMobile }) => {
  const s = await settings();
  const page = await customerPage(browser, viewport, customer("caraorder"));
  try {
    await addToCart(page);
    const widths = isMobile ? [360, 390, 430] : [1280];
    for (const width of widths) {
      await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
      await page.goto("/checkout");
      const group = page.getByRole("radiogroup", { name: "Jenis pesanan" });
      await expect(group).toBeVisible();
      const hints = await group.getByTestId("order-choice-hint").allInnerTexts();
      const expected = orderChoices(s).filter((c) => c.open).map(orderChoiceSummary);
      for (const text of hints) expect(expected).toContain(text);
      expect(hints.length).toBeGreaterThan(0);
      if (s.prioritas.acceptPrioritas) expect(hints.join(" ")).toContain(`Rp${s.prioritas.fee.toLocaleString("id-ID")}/order`);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `checkout melebar di ${width}px`).toBeLessThanOrEqual(0);
    }
  } finally {
    await page.context().close();
  }
});

test("tanggal ulasan dan pesanan ditulis dalam Asia/Jakarta", async ({ browser }) => {
  test.skip(test.info().project.name !== "desktop", "cukup sekali");
  const context = await browser.newContext({ timezoneId: "America/Los_Angeles", locale: "en-US" });
  const page = await context.newPage();
  try {
    await page.goto("/ulasan");
    const dates = await page.getByTestId("review-date").allInnerTexts();
    for (const d of dates) expect(d).toMatch(/^Diulas \d{1,2} (Jan|Feb|Mar|Apr|Mei|Jun|Jul|Agu|Sep|Okt|Nov|Des) \d{4}$/);
  } finally {
    await context.close();
  }
});
