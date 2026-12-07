import { expect, type BrowserContext, type Page } from "@playwright/test";
import { deflateSync } from "node:zlib";
import { E2E } from "./env";

export type Account = { email: string; name: string };

export const OWNER: Account = { email: E2E.ownerEmail, name: "Owner E2E" };

let seq = 0;
export function customer(tag: string): Account {
  seq += 1;
  const id = `${tag}-${Date.now().toString(36)}-${seq}`;
  return { email: `${id}@e2e.test`, name: `Kak ${tag.charAt(0).toUpperCase()}${tag.slice(1)}` };
}

export async function pickGoogleAccount(context: BrowserContext, trigger: () => Promise<void>, account: Account) {
  const [popup] = await Promise.all([context.waitForEvent("page"), trigger()]);
  await popup.waitForLoadState("domcontentloaded");
  const existing = popup.getByText(account.email, { exact: false });
  if (await existing.count()) {
    await existing.first().click();
  } else {
    await popup.getByText(/Add new account/i).click();
    await popup.locator("#email-input").fill(account.email);
    await popup.locator("#display-name-input").fill(account.name);
    await popup.locator("#sign-in").click();
  }
  await popup.waitForEvent("close", { timeout: 30_000 }).catch(() => undefined);
}

export async function loginCustomer(page: Page, account: Account, next = "/account") {
  await page.goto(`/login?next=${encodeURIComponent(next)}`);
  const button = page.getByRole("button", { name: /Lanjut dengan Google/ });
  await expect(button).toBeEnabled();
  await pickGoogleAccount(page.context(), () => button.click(), account);
  await page.waitForURL((url) => url.pathname === next.split("?")[0], { timeout: 30_000 });
}

export async function loginOwner(page: Page) {
  await page.goto("/admin/login");
  const button = page.getByRole("button", { name: /Google/ });
  await expect(button).toBeEnabled();
  await pickGoogleAccount(page.context(), () => button.click(), OWNER);
  await page.waitForURL(/\/admin\/dashboard/, { timeout: 45_000 });
}

function crc32(buf: Buffer) {
  let c = ~0;
  for (const b of buf) {
    c ^= b;
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Buffer) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

export function pngImage(width = 64, height = 48, rgb: [number, number, number] = [240, 120, 160]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3).map((_, i) => rgb[i % 3])]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

export const proofFile = (name = "bukti.png") => ({ name, mimeType: "image/png", buffer: pngImage() });

const IGNORED_CONSOLE = [/Download the React DevTools/i, /\[Fast Refresh\]/i, /\[HMR\]/i];

export function watchConsole(page: Page) {
  const problems: string[] = [];
  page.on("console", (m) => {
    if (m.type() !== "error") return;
    const text = m.text();
    if (IGNORED_CONSOLE.some((r) => r.test(text))) return;
    problems.push(`console: ${text.slice(0, 300)}`);
  });
  page.on("pageerror", (err) => problems.push(`pageerror: ${err.message.slice(0, 300)}`));
  return problems;
}

export async function imageLoaded(page: Page, selector: string) {
  const img = page.locator(selector).first();
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
}
