import { expect, test, type Page } from "@playwright/test";
import { DEFAULT_ANTRI_PRICES } from "../src/lib/antri";
import { rupiah } from "../src/lib/format";
import { RESTAURANTS } from "../src/lib/mock-data";

const ORDER = ["hero", "home-restaurants", "home-categories", "Ulasan pelanggan", "cara-pesan", "jadwal", "home-jasa-antri", "Ikutin hunting kami"];

async function sectionOrder(page: Page) {
  return page.locator("main section").evaluateAll((els) =>
    els
      .filter((el) => !el.parentElement?.closest("section"))
      .map((el) => el.getAttribute("data-testid") || el.id || (el.querySelector("h1") ? "hero" : el.querySelector(".kicker")?.textContent?.trim() ?? "")),
  );
}

test("urutan section beranda tetap, ulasan tetap di antara kategori dan cara pesan", async ({ page, isMobile }) => {
  const widths = isMobile ? [360, 390, 430] : [1280];
  for (const width of widths) {
    await page.setViewportSize({ width, height: isMobile ? 844 : 900 });
    await page.goto("/");
    const order = await sectionOrder(page);
    const expected = ORDER.filter((k) => order.includes(k));
    expect(order.filter((k) => ORDER.includes(k)), `urutan section di ${width}px`).toEqual(expected);
    expect(expected.length).toBeGreaterThanOrEqual(ORDER.length - 1);
  }
});

test("isi beranda gak dobel: tagline, label hunting, marquee, status batch", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("main").getByText("Your cravings.", { exact: false })).toHaveCount(0);
  await expect(page.locator("footer").getByText("Your cravings.", { exact: false })).toHaveCount(1);
  await expect(page.getByText("Bandung Food Hunting", { exact: true })).toHaveCount(1);
  const statuses = page.getByTestId("batch-status");
  const copies = await statuses.count();
  expect(copies).toBeGreaterThan(0);
  const texts = new Set(await statuses.allTextContents());
  expect(texts.size, "semua status batch di beranda ngomong hal yang sama").toBe(1);
  const [text] = [...texts];
  expect(text).toMatch(/^(Batch #\d+ · .+ lagi buka · belanja .+ · (order sebelum .+|masih bisa ikut)|Batch berikutnya: .+|Belum ada batch yang buka\..*)$/);
  const hidden = page.locator("[aria-hidden='true'] [data-testid='batch-status']");
  expect(await hidden.count(), "salinan marquee disembunyikan dari pembaca layar").toBeGreaterThan(0);
});

test("tanpa JavaScript: resto, harga jasa antri, dan isi beranda sudah ada di HTML", async ({ browser }) => {
  test.skip(test.info().project.name !== "desktop", "cukup sekali");
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  try {
    await page.goto("/restaurants");
    for (const r of RESTAURANTS.slice(0, 3)) await expect(page.getByRole("heading", { name: r.name, exact: true }).first()).toBeAttached();
    await expect(page.getByTestId("category-chip").first()).toBeAttached();

    await page.goto("/jasa-antri");
    await expect(page.getByRole("table", { name: "Harga jasa antri" })).toBeAttached();
    await expect(page.getByText(rupiah(DEFAULT_ANTRI_PRICES.weekdaySmall)).first()).toBeAttached();
    await expect(page.getByTestId("antri-place").filter({ hasText: "Tji Laki 9" })).toHaveCount(1);

    await page.goto("/");
    await expect(page.getByTestId("home-restaurants")).toBeAttached();
    await expect(page.getByTestId("home-jasa-antri")).toBeAttached();
  } finally {
    await context.close();
  }
});
