import { expect, test, type Page } from "@playwright/test";
import { customer, pickGoogleAccount, pngImage } from "./helpers";
import { expectImageLoaded, ownerPage } from "./flows";

async function createInvite(admin: Page, label: string) {
  await admin.goto("/admin/reviews");
  await admin.getByRole("button", { name: "Link undangan" }).click();
  await admin.locator("#inv-label").fill(label);
  await admin.getByRole("button", { name: /Bikin link/ }).click();
  const item = admin.locator("li").filter({ hasText: label }).filter({ has: admin.getByRole("button", { name: /Salin link/ }) }).first();
  const url = (await item.locator("p.truncate").innerText()).trim();
  expect(url.startsWith(`${new URL(admin.url()).origin}/ulasan/`), "link pakai NEXT_PUBLIC_SITE_URL").toBe(true);
  return url;
}

test("link undangan: login balik ke token, ulasan + foto masuk moderasi, link yang dicabut gak berlaku", async ({ browser, viewport }) => {
  const admin = await ownerPage(browser, viewport);
  const stamp = Date.now().toString(36);
  const useUrl = await createInvite(admin, `Pakai ${stamp}`);
  const revokeUrl = await createInvite(admin, `Cabut ${stamp}`);

  const context = await browser.newContext({ viewport: viewport ?? undefined, locale: "id-ID", timezoneId: "Asia/Jakarta" });
  const page = await context.newPage();
  await page.goto(useUrl);
  await expect(page.getByText("Masuk dulu ya")).toBeVisible({ timeout: 20_000 });
  await page.getByRole("link", { name: /Masuk dengan Google/ }).click();
  await page.waitForURL(/\/login\?next=%2Fulasan%2F/);
  const button = page.getByRole("button", { name: /Lanjut dengan Google/ });
  await expect(button).toBeEnabled();
  await pickGoogleAccount(context, () => button.click(), customer("invite"));
  await page.waitForURL((u) => u.pathname === new URL(useUrl).pathname, { timeout: 30_000 });

  const text = `Ulasan undangan ${stamp}: jastipnya cepet dan rapi.`;
  await page.getByRole("radio", { name: "4 bintang" }).click();
  await page.locator("#review-text").fill(text);
  await page.locator("label").filter({ hasText: "Pilih foto" }).locator("input[type=file]").setInputFiles({ name: "foto.png", mimeType: "image/png", buffer: pngImage(80, 60, [200, 140, 90]) });
  await page.getByRole("button", { name: /Kirim ulasan/ }).click();
  await expect(page.getByText("Makasih banyak, kak!")).toBeVisible({ timeout: 30_000 });

  await page.goto(useUrl);
  await expect(page.getByText("Link ini udah gak berlaku")).toBeVisible({ timeout: 20_000 });

  await admin.getByRole("button", { name: "Link undangan" }).click();
  const row = admin.getByTestId("invite-row").filter({ hasText: `Cabut ${stamp}` });
  await row.getByRole("button", { name: "Cabut", exact: true }).click();
  await expect(row).toHaveAttribute("data-status", "revoked", { timeout: 20_000 });

  await page.goto(revokeUrl);
  await expect(page.getByText("Link ini udah gak berlaku")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Link ulasan ini udah dicabut admin.")).toBeVisible();

  await admin.goto("/admin/reviews");
  const card = admin.locator(".panel").filter({ hasText: text }).first();
  await expectImageLoaded(card.getByTestId("review-photo"));

  await context.close();
  await admin.context().close();
});
