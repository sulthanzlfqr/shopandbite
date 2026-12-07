import { expect, test, type Page } from "@playwright/test";
import { customer, loginCustomer, loginOwner, watchConsole } from "./helpers";
import { MENU } from "./flows";

const PUBLIC = ["/", "/restaurants", `/restaurants/${MENU.slug}`, "/jasa-antri", "/ulasan", "/ketentuan", "/request", "/track", "/cart", "/login"];
const ACCOUNT = ["/account", "/account/orders", "/jasa-antri", "/checkout"];
const ADMIN = ["/admin/dashboard", "/admin/orders", "/admin/antri", "/admin/batches", "/admin/shopping-list", "/admin/finance", "/admin/payments", "/admin/vouchers", "/admin/requests", "/admin/reviews", "/admin/restaurants", "/admin/products", "/admin/menu", "/admin/settings", "/admin/print"];

const CSP = /Content Security Policy|Refused to (load|connect|frame|execute)/i;
const HYDRATION = /hydrat|did not match|server rendered HTML/i;

async function sweep(page: Page, paths: string[]) {
  const problems = watchConsole(page);
  for (const path of paths) {
    const before = problems.length;
    await page.goto(path, { waitUntil: "load" });
    await expect(page.locator("main, [data-admin-main], body").first()).toBeVisible();
    await page.waitForTimeout(1500);
    for (const p of problems.slice(before)) problems[problems.indexOf(p)] = `${path} → ${p}`;
  }
  return problems;
}

test("console bersih: halaman publik", async ({ page }) => {
  const problems = await sweep(page, PUBLIC);
  expect(problems.filter((p) => CSP.test(p)), "CSP").toEqual([]);
  expect(problems.filter((p) => HYDRATION.test(p)), "hydration").toEqual([]);
  expect(problems, "console error").toEqual([]);
});

test("console bersih: halaman akun customer", async ({ page }) => {
  await loginCustomer(page, customer("console"));
  const problems = await sweep(page, ACCOUNT);
  expect(problems, "console error").toEqual([]);
});

test("console bersih: halaman admin", async ({ page }) => {
  await loginOwner(page);
  const problems = await sweep(page, ADMIN);
  expect(problems, "console error").toEqual([]);
});
