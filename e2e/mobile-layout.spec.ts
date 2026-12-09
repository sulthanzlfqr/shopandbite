import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { customer } from "./helpers";
import { addToCart, checkout, customerPage, ownerPage } from "./flows";

const WIDTHS = [360, 390, 430];
const ADMIN_PAGES = ["dashboard", "orders", "menu", "products", "restaurants", "batches", "antri", "finance", "payments", "print", "requests", "reviews", "settings", "shopping/b-e2e", "shopping/hari-ini", "shopping-list", "shopping-list?hari=semua", "shopping-list?group=b-e2e", "vouchers", "whatsapp"];
const SHOTS = process.env.E2E_SHOTS_DIR;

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
      if (clipped) continue;
      const id = el.getAttribute("data-testid") ?? el.getAttribute("aria-label") ?? (el.textContent ?? "").trim().slice(0, 40);
      out.push(`${el.tagName.toLowerCase()}[${id}] ${Math.round(r.left)}..${Math.round(r.right)} / ${vw}`);
    }
    return { scroll: document.documentElement.scrollWidth - vw, offenders: out.slice(0, 8) };
  });
}

async function check(page: Page, name: string, width: number) {
  await page.waitForLoadState("load");
  await page.waitForTimeout(800);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name.replace(/[/?=&]/g, "-")}-${width}.png`), fullPage: true });
  const res = await overflow(page);
  expect.soft(res, `${name} @${width}px`).toEqual({ scroll: 0, offenders: [] });
}

test("tata letak mobile 360/390/430: admin, pembayaran, detail order", async ({ browser }, info) => {
  test.skip(info.project.name !== "mobile", "cuma dicek di project mobile");
  test.setTimeout(600_000);
  const buyer = customer("layout");
  const page = await customerPage(browser, { width: 390, height: 844 }, buyer);
  await addToCart(page);
  const id = await checkout(page);

  const admin = await ownerPage(browser, { width: 390, height: 844 });
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(`/payment?order=${encodeURIComponent(id)}`);
    await expect(page.getByTestId("proof-card")).toBeVisible({ timeout: 30_000 });
    await check(page, "payment", width);
    await page.goto(`/account/orders/${encodeURIComponent(id)}`);
    await expect(page.getByTestId("order-timeline")).toBeVisible({ timeout: 30_000 });
    await check(page, "order-detail", width);

    await admin.setViewportSize({ width, height: 844 });
    for (const name of ADMIN_PAGES) {
      await admin.goto(`/admin/${name}`);
      await expect(admin.locator("main :is(h1, h2, p)").first()).toBeVisible({ timeout: 30_000 });
      await check(admin, `admin-${name}`, width);
    }
    await admin.goto(`/admin/orders?open=${encodeURIComponent(id)}`);
    await expect(admin.getByRole("dialog")).toBeVisible({ timeout: 30_000 });
    await check(admin, "admin-order-drawer", width);
    await admin.getByTestId("wa-send").click();
    await expect(admin.getByTestId("wa-sheet")).toBeVisible({ timeout: 30_000 });
    await check(admin, "admin-wa-sheet", width);
  }
  await admin.context().close();
  await page.context().close();
});
