import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { generateInviteToken, hashInviteToken, inviteIdFromToken, reviewIdFor } from "./review-tokens";
import { applyStats, averageRating, canReviewOrder, claimInvite, displayNameFor, inviteMessage, inviteState, moderateReview, parseReviewInput, photoKeyPattern, type InviteDoc } from "./reviews";
import type { Review } from "./types";

const NOW = Date.parse("2026-12-06T03:00:00Z");
const DAY = 24 * 60 * 60 * 1000;

class InviteStore {
  invites = new Map<string, InviteDoc>();
  claims = new Set<string>();
  reviews = new Set<string>();

  create(days = 30) {
    const token = generateInviteToken();
    this.invites.set(hashInviteToken(token), { status: "active", expiresAtMs: NOW + days * DAY });
    return token;
  }

  submit(token: string, uid: string, now = NOW) {
    const id = inviteIdFromToken(token);
    const invite = id ? this.invites.get(id) : null;
    const check = claimInvite(invite, now, this.claims.has(uid));
    if (!check.ok) return check;
    this.invites.set(id!, { ...invite!, status: "used" });
    this.claims.add(uid);
    this.reviews.add(reviewIdFor("invite", id!));
    return check;
  }

  revoke(token: string) {
    const id = hashInviteToken(token);
    const invite = this.invites.get(id);
    if (invite && invite.status !== "used") this.invites.set(id, { ...invite, status: "revoked" });
  }
}

describe("ulasan: token undangan", () => {
  it("token acak base62 22 karakter (lebih dari 128 bit), yang disimpan cuma hash-nya", () => {
    const a = generateInviteToken();
    const b = generateInviteToken();
    assert.match(a, /^[A-Za-z0-9]{22}$/);
    assert.ok(22 * Math.log2(62) >= 128);
    assert.notEqual(a, b);
    const store = new InviteStore();
    const token = store.create();
    assert.equal(store.invites.has(token), false);
    assert.equal(store.invites.has(hashInviteToken(token)), true);
    assert.match(hashInviteToken(token), /^[a-f0-9]{64}$/);
  });

  it("token cuma bisa dipakai sekali", () => {
    const store = new InviteStore();
    const token = store.create();
    assert.equal(store.submit(token, "u1").ok, true);
    const again = store.submit(token, "u2");
    assert.equal(again.ok, false);
    assert.match(!again.ok ? again.error : "", /udah dipakai/);
    assert.equal(store.reviews.size, 1);
  });

  it("token kedaluwarsa ditolak", () => {
    const store = new InviteStore();
    const token = store.create(1);
    const late = store.submit(token, "u1", NOW + 2 * DAY);
    assert.equal(late.ok, false);
    assert.match(!late.ok ? late.error : "", /kedaluwarsa/);
    assert.equal(inviteState({ status: "active", expiresAtMs: NOW }, NOW), "expired");
  });

  it("token yang dicabut ditolak", () => {
    const store = new InviteStore();
    const token = store.create();
    store.revoke(token);
    const res = store.submit(token, "u1");
    assert.equal(res.ok, false);
    assert.match(!res.ok ? res.error : "", /dicabut/);
  });

  it("satu akun cuma bisa pakai satu token", () => {
    const store = new InviteStore();
    const first = store.create();
    const second = store.create();
    assert.equal(store.submit(first, "u1").ok, true);
    const res = store.submit(second, "u1");
    assert.equal(res.ok, false);
    assert.match(!res.ok ? res.error : "", /udah pernah kasih ulasan/);
    assert.equal(store.invites.get(hashInviteToken(second))?.status, "active");
  });

  it("token ngawur ditolak tanpa nyentuh database", () => {
    assert.equal(inviteIdFromToken("pendek"), null);
    assert.equal(inviteIdFromToken("../../etc/passwd/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"), null);
    assert.equal(inviteIdFromToken(123), null);
    assert.equal(claimInvite(null, NOW, false).ok, false);
  });

  it("pesan WhatsApp sesuai template", () => {
    assert.equal(inviteMessage("https://x.id/u/abc"), "Halo kak! Makasih udah langganan jastip di Shop and Bite. Boleh minta ulasan jujurnya lewat link ini ya:\n\nhttps://x.id/u/abc\n\nCukup isi sekali, makasih banyak!");
  });
});

describe("ulasan: dari pesanan", () => {
  it("cuma pesanan selesai milik sendiri yang bisa diulas", () => {
    assert.equal(canReviewOrder({ customerId: "u1", status: "completed" }, "u1").ok, true);
    for (const status of ["pending-confirmation", "awaiting-payment", "processing", "shopping", "ready-to-ship", "shipping", "cancelled"] as const) {
      const res = canReviewOrder({ customerId: "u1", status }, "u1");
      assert.equal(res.ok, false, status);
    }
    const other = canReviewOrder({ customerId: "u2", status: "completed" }, "u1");
    assert.equal(other.ok, false);
    assert.equal(!other.ok && other.status, 404);
    assert.equal(canReviewOrder(undefined, "u1").ok, false);
  });

  it("satu pesanan satu ulasan lewat id yang tetap", () => {
    assert.equal(reviewIdFor("order", "SNB-1-ABCD"), reviewIdFor("order", "SNB-1-ABCD"));
    assert.notEqual(reviewIdFor("order", "SNB-1-ABCD"), reviewIdFor("order", "SNB-1-ABCE"));
  });
});

describe("ulasan: form", () => {
  it("rating, panjang teks, dan nama tampilan divalidasi", () => {
    const ok = parseReviewInput({ rating: 5, text: "  Mantap banget jastipnya!  ", nameStyle: "first" });
    assert.ok(!("error" in ok));
    assert.equal(ok.text, "Mantap banget jastipnya!");
    assert.ok("error" in parseReviewInput({ rating: 0, text: "Mantap banget", nameStyle: "first" }));
    assert.ok("error" in parseReviewInput({ rating: 4.5, text: "Mantap banget", nameStyle: "first" }));
    assert.ok("error" in parseReviewInput({ rating: 5, text: "pendek", nameStyle: "first" }));
    assert.ok("error" in parseReviewInput({ rating: 5, text: "x".repeat(501), nameStyle: "first" }));
    assert.ok("error" in parseReviewInput({ rating: 5, text: "Mantap banget", nameStyle: "nickname" }));
  });

  it("nama tampilan", () => {
    assert.equal(displayNameFor("Rina Ayu Lestari", "full"), "Rina Ayu Lestari");
    assert.equal(displayNameFor("Rina Ayu Lestari", "first"), "Rina");
    assert.equal(displayNameFor("rina ayu lestari", "initials"), "R. A. L.");
    assert.equal(displayNameFor("   ", "full"), "Pelanggan");
  });

  it("foto cuma boleh dari folder milik user sendiri", () => {
    const re = photoKeyPattern("user_1");
    assert.ok(re.test("review-photos/user_1/123e4567-e89b-12d3-a456-426614174000.jpg"));
    assert.ok(!re.test("review-photos/user_2/123e4567-e89b-12d3-a456-426614174000.jpg"));
    assert.ok(!re.test("review-photos/user_1/123e4567-e89b-12d3-a456-426614174000.gif"));
    assert.ok(!re.test("proofs/SNB-1-ABCD/1.jpg"));
  });
});

describe("ulasan: moderasi", () => {
  const review = { status: "pending", rating: 4 } as Pick<Review, "status" | "rating">;

  it("admin gak bisa ngubah isi atau rating", () => {
    for (const input of [
      { action: "publish", text: "diganti", rating: 1 },
      { action: "hide", reason: "spam", text: "diganti", rating: 5, displayName: "X" },
      { action: "reply", reply: "Makasih kak!", text: "diganti", rating: 1, source: "order" },
    ]) {
      const res = moderateReview(review, input, "admin@x", "2026-12-06T10:00");
      assert.ok(!("error" in res));
      for (const key of ["text", "rating", "displayName", "source", "uid", "favoriteRestaurantId"]) assert.equal(key in res.patch, false, `${input.action} nyentuh ${key}`);
    }
    assert.ok("error" in moderateReview(review, { action: "edit", text: "baru" }, "admin@x", "2026-12-06T10:00"));
  });

  it("sembunyikan wajib pakai alasan yang valid", () => {
    assert.ok("error" in moderateReview(review, { action: "hide" }, "a", "t"));
    assert.ok("error" in moderateReview(review, { action: "hide", reason: "gak suka" }, "a", "t"));
    const ok = moderateReview(review, { action: "hide", reason: "personal-data" }, "a", "t");
    assert.ok(!("error" in ok) && ok.patch.hiddenReason === "personal-data");
  });

  it("balasan bisa dihapus dan dibatasi 500 karakter", () => {
    const cleared = moderateReview(review, { action: "reply", reply: "  " }, "a", "t");
    assert.ok(!("error" in cleared) && cleared.patch.reply === null);
    assert.ok("error" in moderateReview(review, { action: "reply", reply: "x".repeat(501) }, "a", "t"));
  });

  it("rata-rata ngitung semua ulasan yang dipublish", () => {
    let stats = applyStats(undefined, 5, 1);
    stats = applyStats(stats, 4, 1);
    stats = applyStats(stats, 1, 1);
    assert.deepEqual(stats, { count: 3, sum: 10, byRating: { "5": 1, "4": 1, "1": 1 } });
    assert.equal(averageRating(stats), 3.3);
    const publishAgain = moderateReview({ status: "published", rating: 1 }, { action: "publish" }, "a", "t");
    assert.ok(!("error" in publishAgain) && publishAgain.statsDelta === 0);
    const hide = moderateReview({ status: "published", rating: 1 }, { action: "hide", reason: "spam" }, "a", "t");
    assert.ok(!("error" in hide) && hide.statsDelta === -1);
    stats = applyStats(stats, 1, -1);
    assert.equal(averageRating(stats), 4.5);
    const hidePending = moderateReview({ status: "pending", rating: 3 }, { action: "hide", reason: "spam" }, "a", "t");
    assert.ok(!("error" in hidePending) && hidePending.statsDelta === 0);
    assert.equal(averageRating({ count: 0, sum: 0 }), 0);
  });
});

describe("status undangan pakai whitelist", () => {
  it("status di luar active/used/revoked dianggap gak valid", async () => {
    const { parseInviteDoc } = await import("./reviews");
    const exp = { toMillis: () => 5000 };
    assert.deepEqual(parseInviteDoc({ status: "active", expiresAt: exp }), { status: "active", expiresAtMs: 5000 });
    assert.deepEqual(parseInviteDoc({ status: "revoked", expiresAt: exp }), { status: "revoked", expiresAtMs: 5000 });
    assert.equal(parseInviteDoc({ status: "disabled", expiresAt: exp }), null);
    assert.equal(parseInviteDoc({ expiresAt: exp }), null);
    assert.equal(inviteState(parseInviteDoc({ status: "dicabut", expiresAt: exp }), 1000), "missing");
  });
});

describe("link undangan pakai alamat situs", () => {
  it("link pendek /u/<token> dari base URL server", async () => {
    const { inviteUrl } = await import("./reviews");
    assert.equal(inviteUrl("https://shopandbite.vercel.app/", "AbC123xyz0AbC123xyz0Ab"), "https://shopandbite.vercel.app/u/AbC123xyz0AbC123xyz0Ab");
  });

  it("link yang dicabut, dipakai, atau kedaluwarsa bilang udah gak berlaku", async () => {
    const { inviteTitle } = await import("./reviews");
    for (const s of ["revoked", "used", "expired"] as const) assert.equal(inviteTitle(s), "Link ini udah gak berlaku");
    assert.equal(inviteTitle("invalid"), "Link gak valid");
    assert.equal(inviteTitle("missing"), "Link gak ketemu");
    assert.equal(inviteTitle("claimed"), "Akun ini udah pernah kasih ulasan");
    assert.equal(inviteTitle("active"), null);
  });
});

describe("cek link undangan sebelum form tampil", () => {
  it("tiap status punya pesan sendiri, bukan pesan generik", async () => {
    const { inviteCheck, INVITE_ERROR } = await import("./reviews");
    const exp = NOW + DAY;
    assert.deepEqual(inviteCheck({ status: "active", expiresAtMs: exp }, NOW, false), { state: "active" });
    assert.deepEqual(inviteCheck(null, NOW, false), { state: "missing", error: INVITE_ERROR.missing });
    assert.deepEqual(inviteCheck({ status: "used", expiresAtMs: exp }, NOW, false), { state: "used", error: INVITE_ERROR.used });
    assert.deepEqual(inviteCheck({ status: "revoked", expiresAtMs: exp }, NOW, false), { state: "revoked", error: INVITE_ERROR.revoked });
    assert.deepEqual(inviteCheck({ status: "active", expiresAtMs: NOW - 1 }, NOW, false), { state: "expired", error: INVITE_ERROR.expired });
    const messages = Object.values(INVITE_ERROR);
    assert.equal(new Set(messages).size, messages.length);
    assert.match(INVITE_ERROR.missing, /gak ketemu/);
    assert.match(INVITE_ERROR.expired, /kedaluwarsa/);
    assert.match(INVITE_ERROR.revoked, /dicabut/);
    assert.match(INVITE_ERROR.used, /udah dipakai/);
  });

  it("akun yang udah klaim undangan dikasih tahu sebelum isi form", async () => {
    const { inviteCheck, INVITE_ERROR } = await import("./reviews");
    assert.deepEqual(inviteCheck({ status: "active", expiresAtMs: NOW + DAY }, NOW, true), { state: "claimed", error: INVITE_ERROR.claimed });
    assert.equal(inviteCheck({ status: "revoked", expiresAtMs: NOW + DAY }, NOW, true).state, "revoked");
  });

  it("alur lengkap: buat, pakai, jadi sudah dipakai; cabut, jadi gak berlaku", async () => {
    const { inviteCheck, inviteTitle } = await import("./reviews");
    const store = new InviteStore();
    const used = store.create();
    const revoked = store.create();
    const look = (token: string, uid: string | null) => inviteCheck(store.invites.get(inviteIdFromToken(token)!), NOW, uid ? store.claims.has(uid) : false);
    assert.equal(look(used, null).state, "active");
    assert.equal(look(used, "u1").state, "active");
    assert.equal(store.submit(used, "u1").ok, true);
    assert.equal(look(used, null).state, "used");
    assert.equal(inviteTitle(look(used, null).state), "Link ini udah gak berlaku");
    assert.equal(look(revoked, "u1").state, "claimed");
    store.revoke(revoked);
    assert.equal(look(revoked, null).state, "revoked");
    assert.equal(inviteTitle(look(revoked, null).state), "Link ini udah gak berlaku");
  });
});
