import { createHash } from "node:crypto";
import { expect, test, type Browser, type Page } from "@playwright/test";
import { getApps, initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { customer, pickGoogleAccount, pngImage } from "./helpers";
import { expectImageLoaded, ownerPage } from "./flows";
import { E2E } from "./env";

const STATE = '[data-testid="invite-state"]:visible';

function db() {
  const app = getApps().find((a) => a.name === "e2e-invite") ?? initializeApp({ projectId: E2E.projectId }, "e2e-invite");
  return getFirestore(app);
}

async function openInvites(admin: Page) {
  await admin.goto("/admin/reviews");
  await admin.getByRole("button", { name: "Link undangan" }).click();
  await expect(admin.getByTestId("invite-base")).toContainText(`${E2E.baseURL}/u/`);
}

async function createInvite(admin: Page, label: string) {
  await admin.locator("#inv-label").fill(label);
  await admin.getByRole("button", { name: /Bikin link/ }).click();
  const item = admin.getByTestId("fresh-link").filter({ hasText: label }).first();
  const url = (await item.getByTestId("invite-url").innerText()).trim();
  expect(url).toMatch(new RegExp(`^${E2E.baseURL.replace(/[.]/g, "\\.")}/u/[A-Za-z0-9]{22}$`));
  await expect(item.getByRole("link", { name: /Tes buka link/ })).toHaveAttribute("href", url);
  const wa = decodeURIComponent((await item.getByRole("link", { name: /Kirim via WhatsApp/ }).getAttribute("href"))!.split("text=")[1]);
  expect(wa).toContain(`\n\n${url}\n\n`);
  return url;
}

async function guestPage(browser: Browser, viewport: { width: number; height: number } | null, javaScriptEnabled = true) {
  const context = await browser.newContext({ viewport: viewport ?? undefined, locale: "id-ID", timezoneId: "Asia/Jakarta", javaScriptEnabled });
  return context.newPage();
}

test("link undangan: buka tanpa login, login balik ke link, ulasan masuk, link jadi dipakai, dan yang dicabut gak berlaku", async ({ browser, viewport }) => {
  const admin = await ownerPage(browser, viewport);
  const stamp = Date.now().toString(36);
  await openInvites(admin);
  const useUrl = await createInvite(admin, `Pakai ${stamp}`);
  const revokeUrl = await createInvite(admin, `Cabut ${stamp}`);
  const origin = new URL(useUrl).origin;
  const token = new URL(useUrl).pathname.split("/").pop()!;

  const noJs = await guestPage(browser, viewport, false);
  await noJs.goto(useUrl);
  await expect(noJs.locator(STATE)).toHaveAttribute("data-state", "login");
  await expect(noJs.locator(STATE).getByText("Masuk dulu ya")).toBeVisible();
  await noJs.goto(`${origin}/u/${"A".repeat(22)}`);
  await expect(noJs.locator(STATE).getByText("Link gak ketemu")).toBeVisible();
  await noJs.goto(`${origin}/u/abc`);
  await expect(noJs.locator(STATE).getByText("Link gak valid")).toBeVisible();

  const context = await browser.newContext({ viewport: viewport ?? undefined, locale: "id-ID", timezoneId: "Asia/Jakarta" });
  const page = await context.newPage();
  await page.goto(`${origin}/ulasan/${token}`);
  await expect(page).toHaveURL(`${origin}/u/${token}`);
  await page.goto(`${useUrl}.`);
  await expect(page.locator(STATE)).toHaveAttribute("data-state", "login", { timeout: 20_000 });
  await page.getByRole("link", { name: /Masuk dengan Google/ }).click();
  await page.waitForURL(new RegExp(`/login\\?next=%2Fu%2F${token}$`));
  const button = page.getByRole("button", { name: /Lanjut dengan Google/ });
  await expect(button).toBeEnabled();
  await pickGoogleAccount(context, () => button.click(), customer("invite"));
  await page.waitForURL((u) => u.pathname === `/u/${token}`, { timeout: 30_000 });

  const text = `Ulasan undangan ${stamp}: jastipnya cepet dan rapi.`;
  await page.getByRole("radio", { name: "4 bintang" }).click();
  await page.locator("#review-text").fill(text);
  await page.locator("label").filter({ hasText: "Pilih foto" }).locator("input[type=file]").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: pngImage(80, 60, [200, 140, 90]) });
  await page.getByRole("button", { name: /Kirim ulasan/ }).click();
  await expect(page.getByText("Makasih banyak, kak!")).toBeVisible({ timeout: 30_000 });

  await page.goto(useUrl);
  await expect(page.locator(STATE)).toHaveAttribute("data-state", "used", { timeout: 20_000 });
  await expect(page.locator(STATE).getByText("Link ulasan ini udah dipakai")).toBeVisible();
  await openInvites(admin);
  await expect(admin.getByTestId("invite-row").filter({ hasText: `Pakai ${stamp}` })).toHaveAttribute("data-status", "used", { timeout: 20_000 });

  await page.goto(revokeUrl);
  await expect(page.locator(STATE)).toHaveAttribute("data-state", "claimed", { timeout: 20_000 });
  await expect(page.locator("#review-text")).toHaveCount(0);

  const res = await page.request.post(`${origin}/api/reviews/invite`, { data: { token: "A".repeat(22) } });
  expect(res.headers()["cache-control"]).toContain("no-store");
  expect(await res.json()).toMatchObject({ state: "missing" });

  const row = admin.getByTestId("invite-row").filter({ hasText: `Cabut ${stamp}` });
  await row.getByRole("button", { name: "Cabut", exact: true }).click();
  await expect(row).toHaveAttribute("data-status", "revoked");
  await expect(row.getByTestId("invite-note")).toContainText("Berhasil dicabut");

  await noJs.goto(revokeUrl);
  await expect(noJs.locator(STATE)).toHaveAttribute("data-state", "revoked");
  await expect(noJs.locator(STATE).getByText("Link ulasan ini udah dicabut admin.")).toBeVisible();

  await admin.goto("/admin/reviews");
  const card = admin.locator(".panel").filter({ hasText: text }).first();
  await expectImageLoaded(card.getByTestId("review-photo"));

  await noJs.context().close();
  await context.close();
  await admin.context().close();
});

test("link format lama: ditandai, dibuat ulang jadi link baru, dan cabut semua yang belum dipakai", async ({ browser, viewport }) => {
  const stamp = Date.now().toString(36);
  const legacyToken = `-Ab_cD3fGh1jK2LmN4pQr5sTu6vWx7yZ8a${stamp}`.slice(0, 43).padEnd(43, "Q");
  const legacyId = createHash("sha256").update(legacyToken).digest("hex");
  await db().collection("reviewInvites").doc(legacyId).set({ label: `Lama ${stamp}`, status: "active", expiresAt: Timestamp.fromMillis(Date.now() + 10 * 86_400_000), createdBy: "seed", createdAt: Timestamp.now() });

  const guest = await guestPage(browser, viewport, false);
  await guest.goto(`${E2E.baseURL}/ulasan/${legacyToken}`);
  await expect(guest).toHaveURL(`${E2E.baseURL}/u/${legacyToken}`);
  await expect(guest.locator(STATE)).toHaveAttribute("data-state", "login");

  const admin = await ownerPage(browser, viewport);
  await openInvites(admin);
  const row = admin.locator(`[data-testid="invite-row"][data-id="${legacyId}"]`);
  await expect(row.getByTestId("invite-legacy")).toHaveText("Format lama");
  await row.getByRole("button", { name: /Buat ulang link/ }).click();
  await expect(row).toHaveAttribute("data-status", "revoked");
  const fresh = admin.getByTestId("fresh-link").filter({ hasText: `Lama ${stamp}` }).first();
  const newUrl = (await fresh.getByTestId("invite-url").innerText()).trim();
  expect(newUrl).toMatch(/\/u\/[A-Za-z0-9]{22}$/);
  const newId = createHash("sha256").update(newUrl.split("/u/")[1]).digest("hex");
  expect((await db().collection("reviewInvites").doc(newId).get()).data()).toMatchObject({ label: `Lama ${stamp}`, status: "active", format: "v2", reissuedFrom: legacyId });
  expect((await db().collection("reviewInvites").doc(legacyId).get()).data()).toMatchObject({ status: "revoked", replacedBy: newId });

  await guest.goto(`${E2E.baseURL}/u/${legacyToken}`);
  await expect(guest.locator(STATE)).toHaveAttribute("data-state", "revoked");
  await guest.goto(newUrl);
  await expect(guest.locator(STATE)).toHaveAttribute("data-state", "login");

  const extra = await createInvite(admin, `Massal ${stamp}`);
  await admin.getByTestId("revoke-all").click();
  const dialog = admin.getByRole("dialog");
  await expect(dialog).toContainText("Cabut semua link yang belum dipakai?");
  await dialog.getByRole("button", { name: "Ya, cabut semua" }).click();
  await expect(dialog).toBeHidden();
  await expect(admin.getByTestId("invite-row").filter({ hasText: `Massal ${stamp}` })).toHaveAttribute("data-status", "revoked");
  await expect(admin.getByTestId("revoke-all")).toBeDisabled({ timeout: 20_000 });
  await guest.goto(extra);
  await expect(guest.locator(STATE)).toHaveAttribute("data-state", "revoked");
  await guest.goto(newUrl);
  await expect(guest.locator(STATE)).toHaveAttribute("data-state", "revoked");

  await guest.context().close();
  await admin.context().close();
});
