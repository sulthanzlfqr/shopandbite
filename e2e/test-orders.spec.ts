import { existsSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { customer } from "./helpers";
import { addToCart, checkout, customerPage, openAdminOrder, ownerPage, uploadProof } from "./flows";
import { E2E } from "./env";

function db() {
  const app = getApps().find((a) => a.name === "e2e-check") ?? initializeApp({ projectId: E2E.projectId }, "e2e-check");
  return getFirestore(app);
}

async function voucherUses(uid: string) {
  const snap = await db().collection("vouchers").doc(E2E.voucher).collection("users").doc(uid).get();
  return (snap.data()?.count as number | undefined) ?? 0;
}

async function orderDoc(id: string) {
  return (await db().collection("orders").doc(id).get()).data();
}

async function inviteSnapshot() {
  const [invites, claims, reviews] = await Promise.all([db().collection("reviewInvites").get(), db().collection("inviteClaims").get(), db().collection("reviews").get()]);
  return JSON.stringify({
    invites: invites.docs.map((d) => [d.id, d.data().status, d.data().usedBy ?? null]).sort(),
    claims: claims.docs.map((d) => [d.id, d.data().inviteId]).sort(),
    inviteReviews: reviews.docs.filter((d) => d.id.startsWith("invite_")).map((d) => d.id).sort(),
  });
}

async function seedUsedInvite(uid: string, tag: string) {
  const id = tag.padEnd(64, "0").slice(0, 64);
  const reviewId = `invite_${id.slice(0, 40)}`;
  const fs = db();
  await fs.collection("reviewInvites").doc(id).set({ label: `E2E ${tag}`, status: "used", usedBy: uid, reviewId, expiresAt: new Date(Date.now() + 86_400_000), createdAt: new Date() });
  await fs.collection("inviteClaims").doc(uid).set({ inviteId: id, reviewId, createdAt: new Date() });
  await fs.collection("reviews").doc(reviewId).set({ source: "invite", status: "pending", rating: 5, text: "ulasan undangan e2e", createdAt: new Date() });
  await fs.collection("reviewMeta").doc(reviewId).set({ uid, inviteId: id, orderId: null, fullName: "E2E", createdAt: new Date() });
}

async function pickOrder(admin: Page, id: string) {
  await admin.locator(`[data-order="${id}"]:visible`).first().click();
}

test("order tes: tandai, filter, batal tandai, hapus permanen bersih total", async ({ browser, viewport }) => {
  const buyer = customer("tes");
  const page = await customerPage(browser, viewport, buyer);
  await addToCart(page);
  const id = await checkout(page, { voucher: E2E.voucher });
  await uploadProof(page);

  const uid = (await orderDoc(id))?.customerId as string;
  expect(uid).toBeTruthy();
  await expect.poll(() => voucherUses(uid)).toBe(1);

  const admin = await ownerPage(browser, viewport);
  const drawer = await openAdminOrder(admin, id);
  await drawer.getByRole("button", { name: "Tandai sebagai order tes" }).click();
  await expect(drawer.getByTestId("test-badge")).toBeVisible({ timeout: 20_000 });
  await expect.poll(async () => (await orderDoc(id))?.isTest).toBe(true);
  await expect.poll(() => voucherUses(uid)).toBe(0);

  await admin.goto("/admin/orders");
  await expect(admin.getByTestId("hide-test")).toBeChecked();
  await expect(admin.locator(`[data-order="${id}"]:visible`)).toHaveCount(0);
  await admin.getByTestId("hide-test").uncheck();
  await expect(admin.locator(`[data-order="${id}"]:visible`).getByTestId("test-badge")).toBeVisible();

  await admin.getByTestId("toggle-select").click();
  await pickOrder(admin, id);
  await admin.getByTestId("selection-bar").getByRole("button", { name: "Batal tandai tes" }).click();
  await expect.poll(async () => (await orderDoc(id))?.isTest, { timeout: 20_000 }).toBe(false);
  await expect.poll(() => voucherUses(uid)).toBe(1);
  await expect(admin.getByTestId("selection-bar")).toHaveCount(0, { timeout: 20_000 });
  await expect(admin.getByTestId("toggle-select")).toHaveText("Pilih order");

  await admin.getByTestId("toggle-select").click();
  await expect(admin.getByTestId("toggle-select")).toHaveText("Selesai pilih");
  await pickOrder(admin, id);
  await admin.getByTestId("selection-bar").getByRole("button", { name: "Tandai order tes" }).click();
  await expect.poll(async () => (await orderDoc(id))?.isTest, { timeout: 20_000 }).toBe(true);
  await expect(admin.getByTestId("selection-bar")).toHaveCount(0, { timeout: 20_000 });

  await seedUsedInvite(uid, Date.now().toString(16));
  const invitesBefore = await inviteSnapshot();

  const again = await openAdminOrder(admin, id);
  await again.getByTestId("test-order-section").getByRole("button", { name: "Hapus permanen" }).click();
  const dialog = admin.getByRole("dialog", { name: `Hapus permanen ${id}`, exact: true });
  await expect(dialog.getByTestId("confirm-delete")).toBeDisabled();
  await dialog.locator("#delete-confirm").fill("HAPUS");
  await expect(dialog.getByTestId("confirm-delete")).toBeDisabled();
  await dialog.locator("#delete-confirm").fill(id);
  await dialog.getByTestId("confirm-delete").click();

  await expect.poll(async () => (await orderDoc(id)) === undefined, { timeout: 30_000 }).toBe(true);
  expect(await voucherUses(uid)).toBe(0);
  const fs = db();
  expect((await fs.collection("vouchers").doc(E2E.voucher).collection("redemptions").doc(id).get()).exists).toBe(false);
  expect((await fs.collection("paymentRefs").where("orderId", "==", id).get()).size).toBe(0);
  expect((await fs.collection("proofHashes").where("orderId", "==", id).get()).size).toBe(0);
  expect((await fs.collection("orders").doc(id).collection("internal").listDocuments()).length).toBe(0);
  const audit = await fs.collection("adminAudit").where("orderId", "==", id).get();
  expect(audit.docs.map((d) => d.data().action)).toContain("order-delete");
  expect(audit.docs.find((d) => d.data().action === "order-delete")?.data().by).toBe(E2E.ownerEmail);
  await expect.poll(() => existsSync(path.join(E2E.storageDir, "private", "proofs", id)), { timeout: 20_000 }).toBe(false);
  expect(await inviteSnapshot(), "hapus order tes gak boleh nyentuh undangan, klaim, atau ulasan undangan").toBe(invitesBefore);

  await admin.goto("/admin/orders");
  await admin.getByTestId("hide-test").uncheck();
  await expect(admin.locator(`[data-order="${id}"]`)).toHaveCount(0);

  await admin.context().close();
  await page.context().close();
});
