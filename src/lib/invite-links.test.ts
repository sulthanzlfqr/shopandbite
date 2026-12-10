import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { GET as legacyRedirect } from "../app/(shop)/ulasan/[token]/route";
import { firestoreFailure, isLegacyInvite, reissuable, reissueDays, reissueDecision, revokeDecision } from "./invite-admin";
import { summarizeInvites } from "./migrations/invite-inspect";
import { generateInviteToken, hashInviteToken, inviteIdFromToken, TOKEN_ALPHABET } from "./review-tokens";
import { INVITE_DEFAULT_DAYS, inviteCheck, inviteMessage, inviteTitle, inviteUrl, normalizeInviteToken, parseInviteDoc } from "./reviews";
import { isPreviewHost, requestOrigin, resolveSiteBase } from "./site-base";

const NOW = Date.parse("2026-12-10T03:00:00Z");
const DAY = 24 * 60 * 60 * 1000;
const ts = (ms: number) => ({ toMillis: () => ms });
const PROD = "shopandbite.vercel.app";

describe("base URL link undangan dari server", () => {
  it("SITE_URL https domain production dipakai, path dan garis miring dibuang", () => {
    assert.deepEqual(resolveSiteBase({ siteUrl: "https://shopandbite.vercel.app/", productionHost: PROD }), { ok: true, base: "https://shopandbite.vercel.app", source: "env" });
    assert.deepEqual(resolveSiteBase({ siteUrl: "https://shopandbite.id/ulasan" }), { ok: true, base: "https://shopandbite.id", source: "env" });
  });

  it("tolak localhost, IP lokal, http, dan alamat preview Vercel", () => {
    for (const siteUrl of ["http://localhost:3000", "https://localhost", "http://127.0.0.1:3100", "https://192.168.1.5", "http://shopandbite.vercel.app", "https://shopandbite-git-fix-invite-links-sulthan.vercel.app", "https://shopandbite-k3j2h1g9f-sulthan.vercel.app"]) {
      const res = resolveSiteBase({ siteUrl, productionHost: PROD });
      assert.equal(res.ok, false, siteUrl);
      if (!res.ok) assert.match(res.reason, /SITE_URL/);
    }
    assert.equal(resolveSiteBase({ siteUrl: "bukan url" }).ok, false);
  });

  it("preview dikenali tanpa info domain production lewat pola -git- atau hash deployment", () => {
    assert.equal(isPreviewHost("shopandbite-git-main-team.vercel.app"), true);
    assert.equal(isPreviewHost("shopandbite-abc123xyz-team.vercel.app"), true);
    assert.equal(isPreviewHost("shopandbite.vercel.app"), false);
    assert.equal(isPreviewHost("shopandbite.id"), false);
    assert.equal(isPreviewHost("lain.vercel.app", PROD), true);
  });

  it("tanpa SITE_URL, pakai host request kalau https dan sama dengan domain production", () => {
    assert.deepEqual(resolveSiteBase({ requestOrigin: "https://shopandbite.vercel.app", productionHost: PROD }), { ok: true, base: "https://shopandbite.vercel.app", source: "request" });
    const preview = resolveSiteBase({ requestOrigin: "https://shopandbite-git-x-team.vercel.app", productionHost: PROD });
    assert.equal(preview.ok, false);
    const other = resolveSiteBase({ requestOrigin: "https://evil.example", productionHost: PROD });
    assert.equal(other.ok, false);
    if (!other.ok) assert.match(other.reason, /bukan domain production/);
    const local = resolveSiteBase({ requestOrigin: "http://localhost:3000" });
    assert.equal(local.ok, false);
    if (!local.ok) assert.match(local.reason, /SITE_URL belum diisi/);
    assert.equal(resolveSiteBase({}).ok, false);
  });

  it("alamat lokal cuma boleh kalau ALLOW_LOCAL_SITE_URL dinyalakan (E2E emulator)", () => {
    assert.deepEqual(resolveSiteBase({ siteUrl: "http://127.0.0.1:3100", allowLocal: true }), { ok: true, base: "http://127.0.0.1:3100", source: "env" });
  });

  it("origin request dibaca dari x-forwarded-host/proto, host aneh ditolak", () => {
    assert.equal(requestOrigin(new Headers({ host: "internal:3000", "x-forwarded-host": "shopandbite.vercel.app", "x-forwarded-proto": "https" })), "https://shopandbite.vercel.app");
    assert.equal(requestOrigin(new Headers({ host: "localhost:3000" })), "http://localhost:3000");
    assert.equal(requestOrigin(new Headers({ host: "shopandbite.id" })), "https://shopandbite.id");
    assert.equal(requestOrigin(new Headers({ host: "a b/c" })), null);
    assert.equal(requestOrigin(new Headers()), null);
  });
});

describe("token undangan aman untuk WhatsApp", () => {
  it("token baru base62 22 karakter tanpa tanda baca dan semua karakter alfabet bisa muncul", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const t = generateInviteToken();
      assert.match(t, /^[A-Za-z0-9]{22}$/);
      for (const c of t) seen.add(c);
    }
    assert.equal(TOKEN_ALPHABET.length, 62);
    assert.equal(seen.size, 62);
  });

  it("hash dihitung dari token yang sama persis saat dibuat dan saat dibuka", () => {
    const t = generateInviteToken();
    assert.equal(inviteIdFromToken(t), hashInviteToken(t));
    assert.match(hashInviteToken(t), /^[a-f0-9]{64}$/);
    assert.notEqual(inviteIdFromToken(t.toLowerCase() === t ? t.toUpperCase() : t.toLowerCase()), hashInviteToken(t));
  });

  it("spasi, karakter tak terlihat, encoding URL, dan tanda baca di ujung dibuang sebelum hashing", () => {
    const t = "AbC123xyz0AbC123xyz0Ab";
    for (const dirty of [` ${t} `, `${t}.`, `${t},`, `${t})`, `(${t}`, `${t}!`, `${t}?`, `"${t}"`, `​${t}​`, `${t}%20`, `%20${t}`, `${t}-`, `${t}_`, `${t}\n`, `*${t}*`]) {
      assert.equal(normalizeInviteToken(dirty), t, JSON.stringify(dirty));
      assert.equal(inviteIdFromToken(dirty), hashInviteToken(t));
    }
  });

  it("token format lama tetap dikenali, termasuk yang diawali - atau _", () => {
    const legacy = "-Ab_cD3fGh1jK2LmN4pQr5sTu6vWx7yZ8aBcDeFgHiJk";
    assert.equal(legacy.length, 44);
    assert.equal(normalizeInviteToken(`${legacy}.`), legacy);
    const old43 = "_Ab_cD3fGh1jK2LmN4pQr5sTu6vWx7yZ8aBcDeFgHiI";
    assert.equal(normalizeInviteToken(` ${old43}`), old43);
  });

  it("token kependekan, kosong, atau berisi karakter asing ditolak", () => {
    for (const bad of ["", "abc", "AbC123xyz0AbC123xyz0A", "AbC123xyz0AbC123xyz0Ab/extra", "AbC123xyz0+bC123xyz0Ab", 42, null]) assert.equal(normalizeInviteToken(bad), null, String(bad));
  });

  it("link pendek /u/<token> dan pesan WA menaruh link di baris sendiri tanpa tanda baca menempel", () => {
    const url = inviteUrl("https://shopandbite.vercel.app", "AbC123xyz0AbC123xyz0Ab");
    assert.equal(url, "https://shopandbite.vercel.app/u/AbC123xyz0AbC123xyz0Ab");
    const msg = inviteMessage(url);
    const lines = msg.split("\n");
    const i = lines.indexOf(url);
    assert.ok(i > 0, "link ada di barisnya sendiri");
    assert.equal(lines[i - 1], "");
    assert.equal(lines[i + 1], "");
    assert.equal(msg[msg.indexOf(url) + url.length], "\n");
  });
});

describe("redirect /ulasan/<token> ke /u/<token>", () => {
  const call = (token: string) => legacyRedirect(new Request(`https://shopandbite.vercel.app/ulasan/${token}`), { params: Promise.resolve({ token }) });

  it("redirect permanen ke format baru dengan token yang sudah dibersihkan", async () => {
    const res = await call("AbC123xyz0AbC123xyz0Ab.");
    assert.equal(res.status, 308);
    assert.equal(res.headers.get("location"), "/u/AbC123xyz0AbC123xyz0Ab");
    const legacy = await call("-Ab_cD3fGh1jK2LmN4pQr5sTu6vWx7yZ8aBcDeFgHiJk");
    assert.equal(legacy.headers.get("location"), "/u/-Ab_cD3fGh1jK2LmN4pQr5sTu6vWx7yZ8aBcDeFgHiJk");
  });

  it("token rusak tetap diteruskan supaya halaman baru menampilkan link gak valid", async () => {
    const res = await call("abc");
    assert.equal(res.headers.get("location"), "/u/abc");
  });
});

describe("state halaman link", () => {
  const doc = (status: string, expiresInDays = 10) => parseInviteDoc({ status, expiresAt: ts(NOW + expiresInDays * DAY) });

  it("valid, sudah dipakai, kedaluwarsa, dicabut, dan tidak ditemukan", () => {
    assert.deepEqual(inviteCheck(doc("active"), NOW, false), { state: "active" });
    assert.equal(inviteCheck(doc("used"), NOW, false).state, "used");
    assert.equal(inviteCheck(doc("active", -1), NOW, false).state, "expired");
    assert.equal(inviteCheck(doc("revoked"), NOW, false).state, "revoked");
    assert.equal(inviteCheck(null, NOW, false).state, "missing");
    assert.equal(inviteCheck(doc("active"), NOW, true).state, "claimed");
  });

  it("tiap state punya judul dan pesan yang jelas", () => {
    for (const state of ["used", "expired", "revoked", "missing"] as const) {
      const check = inviteCheck(state === "missing" ? null : doc(state === "expired" ? "active" : state, state === "expired" ? -1 : 10), NOW, false);
      assert.ok(check.error && check.error.length > 20, state);
      assert.ok(inviteTitle(check.state));
    }
    assert.equal(inviteTitle("invalid"), "Link gak valid");
  });
});

describe("cabut dan buat ulang link", () => {
  it("cabut: sukses, sudah dicabut dianggap sukses, dipakai dan gak ketemu ditolak dengan alasan", () => {
    assert.deepEqual(revokeDecision({ status: "active" }), { ok: true });
    assert.deepEqual(revokeDecision({ status: "revoked" }), { ok: true, already: true });
    const used = revokeDecision({ status: "used" });
    assert.equal(used.ok, false);
    if (!used.ok) {
      assert.equal(used.status, 409);
      assert.match(used.error, /udah dipakai/);
    }
    const missing = revokeDecision(undefined);
    assert.equal(!missing.ok && missing.status, 404);
  });

  it("error database dipetakan jadi alasan spesifik, termasuk kuota habis", () => {
    const quota = firestoreFailure(Object.assign(new Error("8 RESOURCE_EXHAUSTED: Quota exceeded."), { code: 8 }), "mencabut link");
    assert.equal(quota.status, 503);
    assert.match(quota.error, /kuota database Firestore lagi habis/);
    assert.equal(firestoreFailure({ code: 14 }, "x").code, "unavailable");
    assert.equal(firestoreFailure({ code: 7 }, "x").code, "permission");
    assert.deepEqual(firestoreFailure(new Error("boom"), "mencabut link"), { status: 500, code: "unknown", error: "Gagal mencabut link. Coba lagi ya." });
  });

  it("buat ulang: format lama yang belum dipakai bisa, yang dipakai atau sudah diganti ditolak", () => {
    assert.equal(isLegacyInvite({ status: "active" }), true);
    assert.equal(isLegacyInvite({ status: "active", format: "v2" }), false);
    assert.deepEqual(reissueDecision({ status: "active" }), { ok: true });
    assert.equal(reissueDecision({ status: "used" }).ok, false);
    assert.equal(reissueDecision({ status: "revoked", replacedBy: "abc" }).ok, false);
    assert.equal(reissueDecision(null).ok, false);
    assert.equal(reissuable({ status: "active" }), true);
    assert.equal(reissuable({ status: "revoked" }), false);
  });

  it("link baru mengikuti masa berlaku link lama, default 30 hari", () => {
    assert.equal(reissueDays({ createdAt: ts(NOW), expiresAt: ts(NOW + 90 * DAY) }), 90);
    assert.equal(reissueDays({ createdAt: ts(NOW), expiresAt: ts(NOW + 2000 * DAY) }), 365);
    assert.equal(reissueDays({}), INVITE_DEFAULT_DAYS);
  });
});

describe("inspeksi undangan per format", () => {
  it("menghitung format lama dan baru per status efektif", () => {
    const id = (n: number) => n.toString(16).padStart(64, "0");
    const s = summarizeInvites(
      [
        { id: id(1), data: { status: "active", expiresAt: ts(NOW + DAY) } },
        { id: id(2), data: { status: "active", expiresAt: ts(NOW - DAY) } },
        { id: id(3), data: { status: "used", expiresAt: ts(NOW + DAY), format: "v2" } },
        { id: id(4), data: { status: "active", expiresAt: ts(NOW + DAY), format: "v2" } },
      ],
      [],
      [],
      NOW,
    );
    assert.deepEqual(s.byFormat, { lama: 2, baru: 2 });
    assert.deepEqual(s.effectiveByFormat, { active: { lama: 1, baru: 1 }, expired: { lama: 1, baru: 0 }, used: { lama: 0, baru: 1 } });
  });
});
