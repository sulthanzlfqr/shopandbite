import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { claimDecision, isAdminToken, parseOwnerEmails, verifyBearer, withoutAdminClaim } from "./admin-check";

const owners = parseOwnerEmails(" Owner@ShopAndBite.id , kedua@contoh.com ,, ");

describe("isAdmin", () => {
  it("OWNER_EMAILS di-trim dan huruf kecil", () => {
    assert.deepEqual(owners, ["owner@shopandbite.id", "kedua@contoh.com"]);
  });

  it("lolos kalau klaim admin, email owner, dan email terverifikasi", () => {
    assert.equal(isAdminToken({ admin: true, email: "OWNER@shopandbite.id ", email_verified: true }, owners), true);
  });

  it("tolak email yang gak ada di OWNER_EMAILS walau punya klaim admin", () => {
    assert.equal(isAdminToken({ admin: true, email: "mantan@contoh.com", email_verified: true }, owners), false);
  });

  it("tolak email owner yang belum terverifikasi", () => {
    assert.equal(isAdminToken({ admin: true, email: "owner@shopandbite.id", email_verified: false }, owners), false);
  });

  it("tolak owner tanpa klaim admin", () => {
    assert.equal(isAdminToken({ email: "owner@shopandbite.id", email_verified: true }, owners), false);
    assert.equal(isAdminToken({ admin: "true", email: "owner@shopandbite.id", email_verified: true }, owners), false);
  });

  it("tolak semua kalau OWNER_EMAILS kosong", () => {
    assert.equal(isAdminToken({ admin: true, email: "owner@shopandbite.id", email_verified: true }, parseOwnerEmails(undefined)), false);
    assert.equal(isAdminToken(null, owners), false);
  });
});

describe("token dicabut", () => {
  const revoked = new Set(["token-dicabut"]);
  const verify = async (idToken: string, checkRevoked: boolean) => {
    if (checkRevoked && revoked.has(idToken)) throw Object.assign(new Error("revoked"), { code: "auth/id-token-revoked" });
    return { uid: "u1", admin: true, email: "owner@shopandbite.id", email_verified: true };
  };

  it("route admin nolak token yang udah dicabut", async () => {
    assert.equal(await verifyBearer("Bearer token-dicabut", verify, true), null);
  });

  it("tanpa cek pencabutan token lama masih kebaca, makanya route admin wajib checkRevoked", async () => {
    const token = await verifyBearer("Bearer token-dicabut", verify, false);
    assert.equal(token?.uid, "u1");
  });

  it("token aktif lolos dan tetap harus lulus isAdmin", async () => {
    const token = await verifyBearer("Bearer token-aktif", verify, true);
    assert.equal(isAdminToken(token, owners), true);
    assert.equal(isAdminToken(token, ["lain@contoh.com"]), false);
  });

  it("header kosong atau salah format ditolak", async () => {
    let calls = 0;
    const counting = async () => { calls++; return {}; };
    assert.equal(await verifyBearer(null, counting, true), null);
    assert.equal(await verifyBearer("Basic abc", counting, true), null);
    assert.equal(calls, 0);
  });
});

describe("klaim admin di /api/admin/claim", () => {
  it("owner baru dapat klaim, owner lama dipertahankan", () => {
    assert.equal(claimDecision({ email: "owner@shopandbite.id", email_verified: true }, owners), "grant");
    assert.equal(claimDecision({ admin: true, email: "owner@shopandbite.id", email_verified: true }, owners), "keep");
  });

  it("non-owner yang masih punya klaim dicabut, pelanggan biasa cuma ditolak", () => {
    assert.equal(claimDecision({ admin: true, email: "mantan@contoh.com", email_verified: true }, owners), "revoke");
    assert.equal(claimDecision({ admin: true, email: "owner@shopandbite.id", email_verified: false }, owners), "revoke");
    assert.equal(claimDecision({ email: "pelanggan@contoh.com", email_verified: true }, owners), "deny");
  });

  it("klaim lain tetap disimpan saat admin dihapus", () => {
    assert.deepEqual(withoutAdminClaim({ admin: true, beta: 1 }), { beta: 1 });
    assert.deepEqual(withoutAdminClaim(undefined), {});
  });
});
