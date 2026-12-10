import { expect, test, type Page } from "@playwright/test";
import { MENU } from "./flows";

async function scrollThrough(page: Page) {
  await page.evaluate(async () => {
    const step = Math.round(window.innerHeight * 0.6);
    for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 120));
    }
  });
}

async function runningLoops(page: Page) {
  return page.evaluate(() =>
    document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity).length,
  );
}

test.describe("dengan reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("beranda tetap lengkap, tanpa animasi dekoratif, dan bisa dipakai", async ({ page }) => {
    await page.goto("/");
    const h1 = page.getByRole("heading", { level: 1 });
    await expect(h1).toHaveText(/Lagi\s+ngidam\s+apa\s+hari\s+ini\?/i);
    const words = await h1.locator("span").evaluateAll((els) => els.map((e) => ({ o: getComputedStyle(e).opacity, t: getComputedStyle(e).transform })));
    for (const w of words) expect(w).toEqual({ o: "1", t: "none" });

    await scrollThrough(page);
    await expect(page.locator(".reveal-item[data-reveal]")).toHaveCount(0);
    const hidden = await page.locator(".reveal-item").evaluateAll((els) => els.filter((e) => Number(getComputedStyle(e).opacity) < 1).length);
    expect(hidden).toBe(0);
    for (const id of ["home-restaurants", "home-categories", "home-jasa-antri"]) await expect(page.getByTestId(id)).toBeVisible();
    await expect(page.locator("#cara-pesan").getByTestId("step")).toHaveCount(6);
    expect(await runningLoops(page)).toBe(0);

    const ticket = page.getByTestId("queue-ticket");
    await ticket.scrollIntoViewIfNeeded();
    await expect(ticket).toContainText("A-012");
    await page.waitForTimeout(3000);
    await expect(ticket).toContainText("A-012");

    const countdown = page.getByTestId("batch-countdown");
    if (await countdown.count()) await expect(countdown).toContainText(/\d{2}/);

    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);

    await page.evaluate(() => window.scrollTo(0, 0));
    await page.locator("#home-search").fill("roti");
    await page.locator("#home-search").press("Enter");
    await page.waitForURL(/\/restaurants\?q=roti/);
  });

  test("tambah ke keranjang tetap jalan: konfirmasi singkat lalu stepper", async ({ page }) => {
    await page.goto(`/restaurants/${MENU.slug}`);
    const card = page.locator("article").filter({ hasText: MENU.product }).first();
    await card.getByRole("button", { name: /Tambah/ }).first().click();
    await expect(card.getByTestId("added-to-cart")).toHaveText(/Masuk keranjang/);
    await expect(card.getByRole("button", { name: "Kurangi" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Keranjang, 1 item/ }).first()).toBeAttached();
  });
});

test.describe("dengan animasi", () => {
  test.use({ reducedMotion: "no-preference" });

  test("konten muncul semua setelah di-scroll dan gak ada layout shift", async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __cls: number };
      w.__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { value: number; hadRecentInput: boolean }[]) if (!e.hadRecentInput) w.__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto("/");
    await page.waitForLoadState("load");
    await page.waitForTimeout(1500);
    await scrollThrough(page);
    await page.waitForTimeout(1500);
    const stuck = await page.locator('.reveal-item[data-reveal="hidden"]').evaluateAll((els) =>
      els.filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.right > 0 && r.left < window.innerWidth && r.bottom < document.documentElement.scrollHeight;
      }).length,
    );
    expect(stuck).toBe(0);
    const cls = await page.evaluate(() => (window as unknown as { __cls: number }).__cls);
    expect(cls).toBeLessThan(0.02);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await expect(page.locator("html")).toHaveAttribute("data-tab", "hidden");
    expect(await runningLoops(page)).toBe(0);
  });
});
