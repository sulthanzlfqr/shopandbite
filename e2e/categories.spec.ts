import { expect, test, type Page } from "@playwright/test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { categoryCountLabel, categoryStats, FOOD_CATEGORIES } from "../src/lib/food-categories";
import type { Product, Restaurant } from "../src/lib/types";
import { ownerPage, MENU } from "./flows";
import { E2E } from "./env";

function db() {
  const app = getApps().find((a) => a.name === "e2e-categories") ?? initializeApp({ projectId: E2E.projectId }, "e2e-categories");
  return getFirestore(app);
}

async function expected() {
  const [rs, ps] = await Promise.all([db().collection("restaurants").get(), db().collection("products").get()]);
  return categoryStats(
    rs.docs.map((d) => ({ ...(d.data() as Restaurant), id: d.id })),
    ps.docs.map((d) => ({ ...(d.data() as Product), id: d.id })),
  );
}

async function noOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

async function setViral(admin: Page, on: boolean) {
  await admin.goto("/admin/menu?restaurant=r-roti-macan");
  await admin.getByRole("button", { name: `Edit ${MENU.product}`, exact: true }).first().click();
  const box = admin.getByRole("checkbox", { name: "Viral" });
  if (on) await box.check();
  else await box.uncheck();
  await admin.getByRole("button", { name: "Simpan menu" }).click();
  await expect(admin.getByRole("button", { name: "Simpan menu" })).toHaveCount(0, { timeout: 20_000 });
}

test("kategori beranda dihitung dari menu aktif, kartu buka halaman resto terfilter per menu", async ({ page, isMobile }) => {
  const stats = await expected();
  expect(stats.Minuman.restaurants, "seed punya minuman di resto yang kategori utamanya bukan Minuman").toBeGreaterThan(0);
  await page.goto("/");
  const section = page.locator("section").filter({ has: page.getByRole("heading", { name: "Mau ngemil apa hari ini?" }) });
  for (const c of FOOD_CATEGORIES) {
    const card = section.locator(`[data-testid="category-card"][data-category="${c.slug}"]`);
    const s = stats[c.name];
    if (c.name === "Viral Food" && s.restaurants === 0) {
      await expect(card, "kartu Viral Food disembunyikan kalau belum ada yang viral").toHaveCount(0);
      continue;
    }
    await expect(card.getByTestId("category-count")).toHaveText(s.restaurants > 0 ? categoryCountLabel(s) : "Segera hadir");
    if (s.restaurants === 0) {
      await expect(card).toHaveAttribute("aria-disabled", "true");
      expect(await card.evaluate((el) => el.tagName)).toBe("DIV");
    } else await expect(card).toHaveAttribute("href", `/restaurants?kategori=${c.slug}`);
  }

  const heroNames = await page.getByTestId("hero-category").allInnerTexts();
  expect(heroNames).toEqual(FOOD_CATEGORIES.filter((c) => stats[c.name].restaurants > 0).slice(0, 5).map((c) => c.name));

  if (isMobile) {
    for (const width of [360, 390, 430]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto("/");
      await section.scrollIntoViewIfNeeded();
      expect(await noOverflow(page), `beranda melebar di ${width}px`).toBeLessThanOrEqual(0);
      const boxes = await section.getByTestId("category-card").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
      for (const right of boxes) expect(right).toBeLessThanOrEqual(width + 1);
    }
  }

  await page.goto("/");
  await section.locator('[data-category="minuman"]').click();
  await page.waitForURL(/\/restaurants\?kategori=minuman/);
  await expect(page.getByRole("button", { name: "Minuman", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("p", { hasText: "resto ditemukan" }).locator("strong").first()).toHaveText(String(stats.Minuman.restaurants));
  await expect(page.getByTestId("category-summary")).toHaveText(`(${categoryCountLabel(stats.Minuman)})`);
  expect(await noOverflow(page)).toBeLessThanOrEqual(0);

  await page.getByRole("button", { name: "Semua", exact: true }).click();
  await expect(page).toHaveURL(/\/restaurants$/);
  await page.goto("/restaurants?category=Minuman");
  await expect(page.getByRole("button", { name: "Minuman", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("beranda tanpa Menu andalan: urutan seksi rapi, data produk ramping, tidak melebar", async ({ page, isMobile }) => {
  const ps = await db().collection("products").get();
  const described = ps.docs.map((d) => d.data() as Product).find((p) => (p.description ?? "").length > 20);
  expect(described, "seed punya menu berdeskripsi").toBeTruthy();
  const res = await page.goto("/");
  const html = (await res?.text()) ?? "";
  expect(html).not.toContain(described!.description);
  await expect(page.getByText("Menu andalan")).toHaveCount(0);
  await expect(page.getByText("Satu gigitan dari tiap resto")).toHaveCount(0);

  const restaurants = page.getByTestId("home-restaurants");
  const categories = page.getByTestId("home-categories");
  await expect(restaurants.getByRole("link", { name: /menu bisa dipesan|Batch berikutnya|Lagi tutup/ }).first()).toBeVisible();
  const order = await page.locator("main section").evaluateAll((els) => els.map((e) => [e.getAttribute("data-testid"), getComputedStyle(e).backgroundColor]));
  const ri = order.findIndex(([id]) => id === "home-restaurants");
  expect(order[ri + 1][0]).toBe("home-categories");
  for (let i = 1; i < order.length; i++) expect(order[i][1], `seksi ${i} beda warna dengan sebelumnya`).not.toBe(order[i - 1][1]);
  await expect(categories).toBeVisible();

  const widths = isMobile ? [360, 390, 430] : [1280, 1440];
  for (const width of widths) {
    await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
    await page.goto("/");
    await restaurants.scrollIntoViewIfNeeded();
    expect(await noOverflow(page), `beranda melebar di ${width}px`).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath(`home-${width}.png`), fullPage: true });
  }
});

test("tandai menu Viral di admin langsung bikin kartu Viral Food aktif di beranda", async ({ browser, viewport, page }) => {
  test.skip(test.info().project.name !== "desktop", "cukup sekali, nulis data bersama");
  const admin = await ownerPage(browser, viewport);
  try {
    await setViral(admin, true);
    await expect.poll(async () => (await db().collection("products").where("name", "==", MENU.product).get()).docs.some((d) => d.data().viral === true), { timeout: 20_000 }).toBe(true);
    const stats = await expected();
    expect(stats["Viral Food"].restaurants).toBeGreaterThan(0);
    const card = page.locator('[data-testid="category-card"][data-category="viral-food"]');
    await expect.poll(async () => {
      await page.goto("/");
      return (await card.count()) ? card.getByTestId("category-count").innerText() : "";
    }, { timeout: 30_000 }).toBe(categoryCountLabel(stats["Viral Food"]));
    await card.click();
    await page.waitForURL(/kategori=viral-food/);
    await expect(page.locator("p", { hasText: "resto ditemukan" }).locator("strong").first()).toHaveText(String(stats["Viral Food"].restaurants));
  } finally {
    await setViral(admin, false);
    await admin.context().close();
  }
});
