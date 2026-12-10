import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { formatInviteSummary, summarizeInvites } from "./migrations/invite-inspect";
import { orderDeletePlan, reviewIdFor } from "./test-orders";
import type { Order } from "./types";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");
const INVITE_COLLECTIONS = /["'`](reviewInvites|inviteClaims)["'`]/;
const READ_ONLY_SCRIPTS = ["inspect-invites.ts", "check-review-dates.ts"];

const TOKEN_FILES = [
  "src/app/(shop)/u/[token]/page.tsx",
  "src/app/(shop)/u/[token]/layout.tsx",
  "src/app/(shop)/ulasan/[token]/route.ts",
  "src/lib/server/invite-view.ts",
  "src/app/api/reviews/invite/route.ts",
  "src/app/api/reviews/route.ts",
  "src/app/api/admin/review-invites/route.ts",
  "src/components/shop/invite-review-page.tsx",
  "src/lib/review-tokens.ts",
  "src/lib/server/reviews.ts",
];

describe("data token undangan gak pernah di-cache", () => {
  it("halaman token, route cek, dan route kirim gak pakai use cache, cacheTag, cacheLife, atau revalidate", () => {
    for (const file of TOKEN_FILES) {
      const src = read(file);
      assert.doesNotMatch(src, /["']use cache/, `${file} pakai "use cache"`);
      assert.doesNotMatch(src, /\bcacheTag\(|\bcacheLife\(|\bunstable_cache\(|revalidateTag\(/, `${file} pakai cache API`);
      assert.doesNotMatch(src, /export const (revalidate|dynamic)\s*=\s*["']?(force-static|\d)/, `${file} dipaksa statis`);
    }
  });

  it("token divalidasi di server per request lewat Admin SDK, bukan dari shell statis", () => {
    const page = read("src/app/(shop)/u/[token]/page.tsx");
    assert.match(page, /await Promise\.all\(\[params, headers\(\)\]\)/);
    assert.match(page, /<Suspense/);
    const view = read("src/lib/server/invite-view.ts");
    assert.match(view, /adminDb\(\)\.collection\("reviewInvites"\)\.doc\(hashInviteToken\(token\)\)\.get\(\)/);
    assert.match(view, /normalizeInviteToken\(raw\)/);
    assert.match(read("src/components/shop/invite-review-page.tsx"), /apiFetch<Check>\("\/api\/reviews\/invite", "POST"/);
  });

  it("respons cek undangan selalu no-store, termasuk saat kena rate limit", () => {
    const route = read("src/app/api/reviews/invite/route.ts");
    assert.match(route, /no-store/);
    const returns = route.match(/return [^;]+;/g) ?? [];
    for (const r of returns) assert.ok(r.includes("NO_STORE") || r === "return limited;", `respons tanpa no-store: ${r}`);
    assert.match(route, /limited\.headers\.set\("Cache-Control"/);
  });
});

describe("hapus order tes gak nyentuh undangan", () => {
  it("ID ulasan yang dihapus selalu order_*, gak mungkin invite_*", () => {
    for (const id of ["SNB-12-ABCD", "invite_x", "../reviewInvites/abc"]) assert.ok(reviewIdFor(id).startsWith("order_"));
  });

  it("modul hapus/tandai order tes dan route admin order gak menyebut koleksi undangan", () => {
    for (const file of ["src/lib/test-orders.ts", "src/lib/server/test-orders.ts", "src/app/api/admin/orders/bulk/route.ts", "src/app/api/admin/orders/[id]/route.ts"]) {
      assert.doesNotMatch(read(file), INVITE_COLLECTIONS, `${file} menyentuh reviewInvites/inviteClaims`);
    }
  });

  it("rencana hapus order cuma berisi file order dan foto ulasan order", () => {
    const order = { id: "SNB-12-ABCD", isTest: true, status: "completed", customerId: "u1", items: [] } as unknown as Order;
    const plan = orderDeletePlan(order, null, undefined);
    for (const key of [...plan.privatePrefixes, ...plan.privateKeys, ...plan.publicKeys]) assert.doesNotMatch(key, /invite/i);
  });
});

describe("script migrasi gak nyentuh undangan", () => {
  it("cuma inspect-invites yang baca koleksi undangan, dan script itu gak nulis apa pun", () => {
    const dir = path.join(ROOT, "scripts");
    for (const name of readdirSync(dir).filter((f) => f.endsWith(".ts"))) {
      const src = readFileSync(path.join(dir, name), "utf8");
      if (READ_ONLY_SCRIPTS.includes(name)) continue;
      assert.doesNotMatch(src, INVITE_COLLECTIONS, `scripts/${name} menyentuh koleksi undangan`);
      assert.doesNotMatch(src, /collection\(\s*["'`]reviews["'`]\s*\)/, `scripts/${name} menyentuh koleksi reviews`);
    }
    for (const name of READ_ONLY_SCRIPTS) {
      const src = read(`scripts/${name}`);
      assert.match(src, /--dry-run/);
      assert.doesNotMatch(src, /\.(set|update|delete|create|add|commit|batch|runTransaction|recursiveDelete)\(/, `scripts/${name} harus read-only`);
    }
    assert.doesNotMatch(read("scripts/check-review-dates.ts"), INVITE_COLLECTIONS);
  });
});

describe("inspect-invites", () => {
  const ts = (ms: number) => ({ toMillis: () => ms });
  const hex = (c: string) => c.repeat(64);
  const NOW = Date.parse("2026-12-08T01:00:00Z");

  it("hitung status tersimpan dan efektif tanpa nampilin hash", () => {
    const invites = [
      { id: hex("a"), data: { status: "active", expiresAt: ts(NOW + 1000), createdAt: ts(NOW - 10) } },
      { id: hex("b"), data: { status: "active", expiresAt: ts(NOW - 1000) } },
      { id: hex("c"), data: { status: "used", expiresAt: ts(NOW + 1000), reviewId: "invite_c", usedAt: ts(NOW - 5) } },
      { id: hex("d"), data: { status: "used", expiresAt: ts(NOW + 1000), reviewId: "invite_hilang" } },
      { id: hex("e"), data: { status: "revoked", expiresAt: ts(NOW + 1000), revokedAt: ts(NOW - 1) } },
      { id: "bukan-hash", data: { status: "aneh" } },
    ];
    const claims = [{ id: "u1", data: { inviteId: hex("c") } }, { id: "u2", data: { inviteId: hex("z") } }];
    const s = summarizeInvites(invites, claims, ["invite_c", "order_SNB-1"], NOW);
    assert.equal(s.total, 6);
    assert.deepEqual(s.stored, { active: 2, used: 2, revoked: 1, aneh: 1 });
    assert.deepEqual(s.effective, { active: 1, expired: 1, used: 2, revoked: 1, missing: 1 });
    assert.equal(s.badId, 1);
    assert.equal(s.missingExpiry, 1);
    assert.equal(s.usedWithoutReview, 1);
    assert.equal(s.orphanClaims, 1);
    assert.equal(s.inviteReviews, 1);
    assert.equal(s.lastRevokedMs, NOW - 1);
    const text = formatInviteSummary(s);
    assert.doesNotMatch(text, /[a-f0-9]{64}/);
    assert.match(text, /Dokumen reviewInvites: 6/);
  });
});
