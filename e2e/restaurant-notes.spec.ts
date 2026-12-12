import { expect, test } from "@playwright/test";
import { customer } from "./helpers";
import { addToCart, checkout, customerPage, MENU, openAdminOrder, ownerPage } from "./flows";

const NOTE = "Gula sedikit <b>ya</b>, pilihin yang masih anget";

test("catatan per resto diisi di keranjang, bertahan sampai checkout, dan tampil di pesanan customer & admin", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("resto-note"));
  await addToCart(page, MENU.slug, "Butter Croissant");

  await page.goto("/cart");
  const field = page.getByLabel(`Catatan untuk ${MENU.restaurant}`);
  await expect(field).toHaveAttribute("placeholder", "Gula sedikit, tolong pilihin yang masih anget");
  await field.fill("x".repeat(230));
  await expect(field).toHaveValue("x".repeat(200));
  await expect(page.getByTestId("restaurant-note").getByText("200/200")).toBeVisible();
  await field.fill(NOTE);
  await expect(page.getByTestId("restaurant-note").getByText(`${NOTE.length}/200`)).toBeVisible();

  await page.goto("/restaurants");
  await page.reload();
  await page.goto("/checkout");
  const checkoutField = page.getByTestId("checkout-restaurant-notes").getByLabel(`Catatan untuk ${MENU.restaurant}`);
  await expect(checkoutField).toHaveValue(NOTE);
  await expect(page.getByLabel(/Catatan untuk pesanan ini/)).toBeVisible();

  const id = await checkout(page);

  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  const note = page.getByTestId("order-restaurant-note").first();
  await expect(note).toContainText(NOTE);
  await expect(page.locator("b", { hasText: /^ya$/ })).toHaveCount(0);

  await page.goto("/cart");
  await expect(page.getByLabel(`Catatan untuk ${MENU.restaurant}`)).toHaveCount(0);
  const stored = await page.evaluate(() => localStorage.getItem("shopandbite-cart-notes-v1"));
  expect(stored).toBeNull();

  const admin = await ownerPage(browser, viewport);
  const drawer = await openAdminOrder(admin, id);
  await expect(drawer.getByTestId("admin-restaurant-notes")).toContainText(NOTE);
  await expect(drawer.getByTestId("admin-restaurant-notes")).toContainText(MENU.restaurant);
  await admin.context().close();
  await page.context().close();
});

test("order dadakan menyimpan catatan per resto", async ({ browser, viewport }) => {
  const page = await customerPage(browser, viewport, customer("resto-note-dadakan"));
  await addToCart(page, MENU.slug, "Pain au Chocolate");
  await page.goto("/checkout");
  await page.getByTestId("checkout-restaurant-notes").getByLabel(`Catatan untuk ${MENU.restaurant}`).fill("Bungkus terpisah ya");
  const id = await checkout(page, { type: "dadakan" });
  await page.goto(`/account/orders/${encodeURIComponent(id)}`);
  await expect(page.getByTestId("order-restaurant-note").first()).toContainText("Bungkus terpisah ya");
  await page.context().close();
});
