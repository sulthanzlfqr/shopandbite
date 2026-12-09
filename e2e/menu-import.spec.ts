import { expect, test, type Page } from "@playwright/test";
import { getApps, initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { MENU_IMPORT_EXAMPLE_TEXT, MENU_IMPORT_PROMPT } from "../src/lib/menu-import/docs";
import type { Product, Restaurant } from "../src/lib/types";
import { ownerPage } from "./flows";
import { E2E } from "./env";

const BOLEN = "r-bolen-tjihapit";
const BOLEN_KACANG = "bolen-tjihapit-01";
const BOLEN_KEJU = "bolen-tjihapit-02";

function db() {
  const app = getApps().find((a) => a.name === "e2e-menu-import") ?? initializeApp({ projectId: E2E.projectId }, "e2e-menu-import");
  return getFirestore(app);
}

async function productData(id: string) {
  return (await db().collection("products").doc(id).get()).data() as Product | undefined;
}

async function productByName(restaurantId: string, name: string) {
  const snap = await db().collection("products").where("restaurantId", "==", restaurantId).where("name", "==", name).get();
  return snap.docs.map((d) => ({ ...(d.data() as Product), id: d.id }))[0];
}

async function restaurantByName(name: string) {
  const snap = await db().collection("restaurants").where("name", "==", name).get();
  return snap.docs.map((d) => ({ ...(d.data() as Restaurant), id: d.id }))[0];
}

async function preview(page: Page, json: unknown) {
  const text = typeof json === "string" ? json : JSON.stringify(json, null, 2);
  await page.getByLabel("JSON dari AI").fill(text);
  await page.getByRole("button", { name: "Cek & preview" }).click();
}

function row(page: Page, name: string) {
  return page.locator(`[data-testid="import-row"][data-name="${name}"]`);
}

async function apply(page: Page, summary: string) {
  await page.getByRole("button", { name: "Terapkan" }).click();
  await expect(page.getByTestId("import-result")).toContainText(summary, { timeout: 30_000 });
}

async function undo(page: Page) {
  const last = page.getByTestId("import-last");
  await last.getByRole("button", { name: "Batalkan import terakhir" }).click();
  await page.getByRole("button", { name: "Ya, batalkan" }).click();
  await expect(last).toContainText("Sudah dibatalkan.", { timeout: 30_000 });
}

async function noOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
}

test("masuk dari Restaurants dan Menu, salin prompt dan format, error dengan path, preview toleran tanpa menulis", async ({ browser, viewport }) => {
  const admin = await ownerPage(browser, viewport);
  await admin.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: E2E.baseURL });

  await admin.goto("/admin/restaurants");
  await admin.getByRole("link", { name: "Import menu (JSON)" }).click();
  await expect(admin).toHaveURL(/\/admin\/menu\/import$/);
  await admin.goto("/admin/menu");
  await admin.getByRole("link", { name: "Import menu (JSON)" }).click();
  await expect(admin).toHaveURL(/\/admin\/menu\/import$/);
  await expect(admin.getByRole("heading", { name: "Import menu (JSON)" })).toBeVisible();

  await admin.getByRole("button", { name: "Salin prompt AI" }).click();
  await expect.poll(() => readClipboard(admin)).toBe(MENU_IMPORT_PROMPT);
  await admin.getByRole("button", { name: "Salin format" }).click();
  await expect.poll(() => readClipboard(admin)).toBe(MENU_IMPORT_EXAMPLE_TEXT);

  const name = `Resto Preview E2E ${test.info().project.name}`;
  await preview(admin, { schemaVersion: 1, mode: "merge", restaurant: { name }, products: [{ name: "Roti A", price: 10000 }, { name: "Roti B", price: "abc" }] });
  await expect(importErrors(admin)).toContainText("products[1].price harus angka");
  await expect(admin.getByText("3. Preview")).toHaveCount(0);

  const body = JSON.stringify({ schemaVersion: 1, mode: "merge", restaurant: { name, category: "Snack" }, products: [{ name: "Cireng Rujak", price: "25k", category: "Snack", warna: "merah" }] }, null, 2);
  await preview(admin, "Ini hasilnya ya:\n```json\n" + body + "\n```");
  await expect(importErrors(admin)).toHaveCount(0);
  await expect(admin.getByText('products[0].price "25k" dibaca jadi 25000')).toBeVisible();
  await expect(admin.getByText("products[0].warna gak dikenal, diabaikan")).toBeVisible();
  await expect(admin.getByText("Resto baru", { exact: true })).toBeVisible();
  const cireng = admin.getByTestId("import-row");
  await expect(cireng).toHaveCount(1);
  await expect(cireng).toHaveAttribute("data-status", "new");
  await expect(cireng.getByLabel("Harga")).toHaveValue(/25\.000/);
  if (viewport && viewport.width < 500) expect(await noOverflow(admin), "halaman import melebar di mobile").toBeLessThanOrEqual(0);
  expect(await restaurantByName(name)).toBeUndefined();
  await admin.context().close();
});

test("merge resto yang ada: preview, edit di tabel, terapkan tanpa menyentuh gambar, lalu batalkan", async ({ browser, viewport }) => {
  const tag = test.info().project.name;
  const reviewName = `Bolen Matcha E2E ${tag}`;
  const drinkName = `Es Kopi Bolen E2E ${tag}`;
  await db().collection("products").doc(BOLEN_KACANG).update({ image: "/favicon.ico" });
  const before = (await productData(BOLEN_KACANG))!;
  const restaurantBefore = (await db().collection("restaurants").doc(BOLEN).get()).data() as Restaurant;
  const admin = await ownerPage(browser, viewport);
  try {
    await admin.goto("/admin/menu/import");
    await preview(admin, {
      schemaVersion: 1,
      mode: "merge",
      restaurant: { name: "BOLEN tjihapit!" },
      products: [
        { name: "Bolen Coklat Kacang", price: 59000, category: "Roti & Bakery", description: "Bolen cokelat kacang hangat." },
        { name: "bolen krim  keju", price: 57000, category: "Roti & Bakery" },
        { name: reviewName, price: 60000, category: "Roti & Bakery", needsReview: true },
        { name: drinkName, price: 22000, category: "Minuman" },
      ],
    });
    await expect(admin.getByText("cocok lewat nama")).toBeVisible();
    const rows = admin.getByTestId("import-row");
    await expect(rows).toHaveCount(4);
    await expect(rows.first()).toHaveAttribute("data-review", "1");
    await expect(rows.first().getByText("Perlu dicek", { exact: true })).toBeVisible();

    const kacang = row(admin, "Bolen Coklat Kacang");
    await expect(kacang).toHaveAttribute("data-status", "price");
    await expect(kacang).toContainText("Rp57.000 → Rp59.000");
    const kejuRow = row(admin, "bolen krim  keju");
    await expect(kejuRow).toHaveAttribute("data-status", "other");
    await expect(kejuRow).toContainText("Nama: Bolen Krim Keju → bolen krim  keju");
    await expect(row(admin, drinkName)).toHaveAttribute("data-status", "new");

    const missing = admin.getByTestId("import-missing");
    await expect(missing).toHaveCount(7);
    for (const box of await missing.getByRole("checkbox").all()) await expect(box).not.toBeChecked();

    const review = row(admin, reviewName);
    await review.getByLabel("Harga").fill("62000");
    await expect(admin.getByText("Akan diterapkan:")).toContainText("2 baru, 2 diperbarui, 0 dinonaktifkan");
    await apply(admin, "2 baru, 2 diperbarui, 0 dinonaktifkan");

    const after = (await productData(BOLEN_KACANG))!;
    expect(after.price).toBe(59000);
    expect(after.description).toBe("Bolen cokelat kacang hangat.");
    expect(after.image).toBe("/favicon.ico");
    expect(after.isAvailable).toBe(true);
    expect(after.excludedBatchIds ?? null).toEqual(before.excludedBatchIds ?? null);
    expect(after.position).toBe(before.position);
    const keju = (await productData(BOLEN_KEJU))!;
    expect(keju.isAvailable).toBe(true);
    expect(keju.name).toBe("bolen krim  keju");

    const created = await productByName(BOLEN, reviewName);
    expect(created.price).toBe(62000);
    expect(created.isAvailable).toBe(true);
    expect(created.excludedBatchIds).toEqual([]);
    const drink = await productByName(BOLEN, drinkName);
    expect([drink.isDrink, drink.jastipFee, drink.feeUnit]).toEqual([true, 5000, "cup"]);

    await expect(admin.getByTestId("import-last")).toContainText("2 baru, 2 diperbarui, 0 dinonaktifkan");
    await undo(admin);

    const restored = (await productData(BOLEN_KACANG))!;
    expect(restored.price).toBe(before.price);
    expect(restored.description).toBe(before.description);
    expect(restored.image).toBe("/favicon.ico");
    expect((await productData(BOLEN_KEJU))!.name).toBe("Bolen Krim Keju");
    expect((await productByName(BOLEN, reviewName)).isAvailable).toBe(false);
    expect((await productByName(BOLEN, drinkName)).isAvailable).toBe(false);
    const restaurantAfter = (await db().collection("restaurants").doc(BOLEN).get()).data() as Restaurant;
    expect(restaurantAfter.menuCategories).toEqual(restaurantBefore.menuCategories);
  } finally {
    await db().collection("products").doc(BOLEN_KACANG).update({ image: before.image === "/favicon.ico" ? "" : before.image ?? "" });
    await admin.context().close();
  }
});

test("resto baru dari file .json masuk batch aktif, replace cuma menonaktifkan, batalkan mengaktifkan lagi", async ({ browser, viewport }) => {
  const tag = test.info().project.name;
  const name = `Resto Import E2E ${tag}`;
  const admin = await ownerPage(browser, viewport);
  let restaurantId: string | null = null;
  try {
    await admin.goto("/admin/menu/import");
    const first = {
      schemaVersion: 1,
      mode: "merge",
      restaurant: { name, category: "Snack", instagram: "@restoimport", fee: { amount: 10000, unit: "pcs" } },
      products: [
        { name: "Cireng Isi", price: 15000, category: "Snack" },
        { name: "Es Teh Manis", price: 8000, category: "Minuman" },
      ],
    };
    await admin.locator('input[type="file"]').setInputFiles({ name: "menu.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(first)) });
    await expect(admin.getByLabel("JSON dari AI")).toHaveValue(/Resto Import E2E/);
    await admin.getByRole("button", { name: "Cek & preview" }).click();
    await expect(admin.getByText("Resto baru", { exact: true })).toBeVisible();
    const batchBox = admin.getByRole("checkbox", { name: /Masukkan ke batch aktif\?/ });
    await expect(batchBox).toBeChecked();
    await expect(admin.getByTestId("import-row")).toHaveCount(2);
    await apply(admin, "2 baru, 0 diperbarui, 0 dinonaktifkan");

    const created = await restaurantByName(name);
    expect(created).toBeDefined();
    restaurantId = created.id;
    expect(created.isAvailable).toBe(true);
    expect(created.instagram).toBe("restoimport");
    expect(created.feeRule).toEqual({ amount: 10000, unit: "pcs" });
    const batch = (await db().collection("batches").doc(E2E.batchId).get()).data()!;
    expect(batch.restaurantIds).toContain(created.id);
    const cireng = await productByName(created.id, "Cireng Isi");
    const teh = await productByName(created.id, "Es Teh Manis");
    expect([cireng.jastipFee, cireng.feeUnit, cireng.isAvailable]).toEqual([10000, "pcs", true]);
    expect([teh.jastipFee, teh.feeUnit, teh.isAvailable]).toEqual([5000, "cup", true]);

    await preview(admin, { ...first, mode: "replace", products: [first.products[0]] });
    await expect(admin.getByText("Mode replace", { exact: true })).toBeVisible();
    const missing = admin.getByTestId("import-missing");
    await expect(missing).toHaveCount(1);
    await expect(missing).toContainText("Es Teh Manis");
    await expect(missing.getByRole("checkbox")).toBeChecked();
    await apply(admin, "0 baru, 0 diperbarui, 1 dinonaktifkan");

    const tehAfter = await productData(teh.id);
    expect(tehAfter, "replace gak boleh menghapus dokumen").toBeDefined();
    expect(tehAfter!.isAvailable).toBe(false);
    expect((await productData(cireng.id))!.isAvailable).toBe(true);

    await undo(admin);
    expect((await productData(teh.id))!.isAvailable).toBe(true);
    expect((await db().collection("restaurants").doc(created.id).get()).data()!.isAvailable).toBe(true);
  } finally {
    if (restaurantId) {
      const owned = await db().collection("products").where("restaurantId", "==", restaurantId).get();
      const batch = db().batch();
      owned.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(db().collection("restaurants").doc(restaurantId));
      batch.update(db().collection("batches").doc(E2E.batchId), { restaurantIds: FieldValue.arrayRemove(restaurantId) });
      await batch.commit();
    }
    await admin.context().close();
  }
});

test("import 100 menu: tombol dikunci dengan progres, klik dobel cuma satu import, lalu batalkan", async ({ browser, viewport }) => {
  const tag = test.info().project.name;
  const name = `Resto Massal E2E ${tag}`;
  const admin = await ownerPage(browser, viewport);
  let restaurantId: string | null = null;
  let posts = 0;
  await admin.route("**/api/admin/menu-import", async (route) => {
    if (route.request().method() === "POST") {
      posts++;
      await new Promise((r) => setTimeout(r, 1500));
    }
    await route.continue();
  });
  try {
    await admin.goto("/admin/menu/import");
    const products = Array.from({ length: 100 }, (_, i) => ({ name: `Kue Massal ${i + 1}`, price: 10000 + i * 100, category: "Snack" }));
    await preview(admin, { schemaVersion: 1, mode: "merge", restaurant: { name, category: "Snack", fee: { amount: 10000, unit: "pcs" } }, products });
    await expect(admin.getByTestId("import-row")).toHaveCount(100);
    const button = admin.getByTestId("import-apply");
    const started = Date.now();
    await button.dblclick();
    await expect(button).toHaveText(/Menyimpan 100 menu/);
    await expect(button).toBeDisabled();
    await expect(admin.getByTestId("import-result")).toContainText("100 baru, 0 diperbarui, 0 dinonaktifkan", { timeout: 30_000 });
    test.info().annotations.push({ type: "import-100-ms", description: String(Date.now() - started - 1500) });
    expect(posts).toBe(1);
    const created = await restaurantByName(name);
    restaurantId = created.id;
    const logs = await db().collection("adminAudit").where("restaurantId", "==", created.id).where("action", "==", "menu-import").get();
    expect(logs.size).toBe(1);
    expect(logs.docs[0].data()).toMatchObject({ status: "done", appliedProducts: 100, totalProducts: 100 });
    expect((await db().collection("products").where("restaurantId", "==", created.id).get()).size).toBe(100);
    await expect(admin.getByTestId("import-last")).toContainText("100 baru");
    await undo(admin);
    const after = await db().collection("products").where("restaurantId", "==", created.id).where("isAvailable", "==", true).get();
    expect(after.size).toBe(0);
  } finally {
    if (restaurantId) {
      const owned = await db().collection("products").where("restaurantId", "==", restaurantId).get();
      const batch = db().batch();
      owned.docs.forEach((d) => batch.delete(d.ref));
      batch.delete(db().collection("restaurants").doc(restaurantId));
      batch.update(db().collection("batches").doc(E2E.batchId), { restaurantIds: FieldValue.arrayRemove(restaurantId) });
      await batch.commit();
    }
    await admin.context().close();
  }
});

function readClipboard(page: Page) {
  return page.evaluate(() => navigator.clipboard.readText()).then((t) => t.replace(/\r\n/g, "\n"));
}

function importErrors(page: Page) {
  return page.getByRole("alert").filter({ hasText: "JSON belum bisa dipakai" });
}
