import { readFileSync } from "node:fs";
import path from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import { assertFails, assertSucceeds, initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from "firebase/firestore";

const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST ?? "127.0.0.1:8080").split(":");
let env: RulesTestEnvironment;

const ADMIN = { admin: true, email: "owner@e2e.test", email_verified: true };

function asAdmin() {
  return env.authenticatedContext("owner", ADMIN).firestore();
}
function asUser(uid = "alice") {
  return env.authenticatedContext(uid, { email: `${uid}@e2e.test`, email_verified: true }).firestore();
}
function asGuest() {
  return env.unauthenticatedContext().firestore();
}

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-rules",
    firestore: { host, port: Number(port), rules: readFileSync(path.resolve(__dirname, "../../firestore.rules"), "utf8") },
  });
});

after(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, "orders/SNB-1-AAAA"), { customerId: "alice", status: "processing", total: 1000 });
    await setDoc(doc(db, "orders/SNB-1-AAAA/internal/notes"), { note: "rahasia" });
    await setDoc(doc(db, "orders/SNB-2-BBBB"), { customerId: "bob", status: "processing", total: 2000 });
    await setDoc(doc(db, "reviews/r-pub"), { status: "published", rating: 5 });
    await setDoc(doc(db, "reviews/r-pending"), { status: "pending", rating: 4 });
    await setDoc(doc(db, "reviewMeta/r-pub"), { uid: "alice", fullName: "Alice A" });
    await setDoc(doc(db, "reviewInvites/inv1"), { status: "active", label: "x" });
    await setDoc(doc(db, "inviteClaims/alice"), { inviteId: "inv1" });
    await setDoc(doc(db, "settings/public"), { acceptDadakan: true });
    await setDoc(doc(db, "settings/private"), { secret: true });
    await setDoc(doc(db, "catalog/public"), { schema: 1, version: 1, index: 0, parts: 1, data: "{}" });
    await setDoc(doc(db, "queuePlaces/open"), { active: true, name: "Tji Laki 9" });
    await setDoc(doc(db, "queuePlaces/closed"), { active: false, name: "Tutup" });
    await setDoc(doc(db, "vouchers/HEMAT2K"), { active: true });
    await setDoc(doc(db, "vouchers/HEMAT2K/uses/alice"), { count: 1 });
    await setDoc(doc(db, "restaurantRequests/req-pub"), { status: "published", name: "Resto A" });
    await setDoc(doc(db, "restaurantRequests/req-pending"), { status: "pending", name: "Resto B" });
    await setDoc(doc(db, "restaurantRequests/req-pub/votes/alice"), { uid: "alice" });
    await setDoc(doc(db, "restaurantRequests/req-pub/votes/bob"), { uid: "bob" });
    await setDoc(doc(db, "adminAudit/a1"), { action: "order-delete", orderId: "SNB-9-ZZZZ", by: "owner" });
  });
});

describe("orders + internal", () => {
  it("customer cuma bisa baca order sendiri", async () => {
    await assertSucceeds(getDoc(doc(asUser("alice"), "orders/SNB-1-AAAA")));
    await assertFails(getDoc(doc(asUser("alice"), "orders/SNB-2-BBBB")));
    await assertFails(getDoc(doc(asGuest(), "orders/SNB-1-AAAA")));
    await assertSucceeds(getDocs(query(collection(asUser("alice"), "orders"), where("customerId", "==", "alice"))));
    await assertFails(getDocs(collection(asUser("alice"), "orders")));
  });

  it("gak ada yang bisa nulis order dari client, termasuk admin", async () => {
    await assertFails(setDoc(doc(asUser("alice"), "orders/SNB-9-ZZZZ"), { customerId: "alice", status: "completed" }));
    await assertFails(updateDoc(doc(asUser("alice"), "orders/SNB-1-AAAA"), { status: "completed" }));
    await assertFails(updateDoc(doc(asAdmin(), "orders/SNB-1-AAAA"), { status: "completed" }));
    await assertFails(deleteDoc(doc(asAdmin(), "orders/SNB-1-AAAA")));
  });

  it("internal cuma admin yang bisa baca, pemilik order pun gak bisa", async () => {
    await assertSucceeds(getDoc(doc(asAdmin(), "orders/SNB-1-AAAA/internal/notes")));
    await assertFails(getDoc(doc(asUser("alice"), "orders/SNB-1-AAAA/internal/notes")));
    await assertFails(setDoc(doc(asAdmin(), "orders/SNB-1-AAAA/internal/notes"), { note: "x" }));
  });

  it("klaim admin tanpa email terverifikasi ditolak", async () => {
    const fake = env.authenticatedContext("mallory", { admin: true, email: "m@x.test", email_verified: false }).firestore();
    await assertFails(getDoc(doc(fake, "orders/SNB-1-AAAA")));
  });
});

describe("reviews + undangan", () => {
  it("publik cuma lihat ulasan yang published", async () => {
    await assertSucceeds(getDoc(doc(asGuest(), "reviews/r-pub")));
    await assertFails(getDoc(doc(asGuest(), "reviews/r-pending")));
    await assertSucceeds(getDocs(query(collection(asGuest(), "reviews"), where("status", "==", "published"))));
    await assertSucceeds(getDoc(doc(asAdmin(), "reviews/r-pending")));
    await assertFails(setDoc(doc(asUser(), "reviews/r-new"), { status: "published", rating: 5 }));
  });

  it("reviewMeta cuma pemilik dan admin", async () => {
    await assertSucceeds(getDoc(doc(asUser("alice"), "reviewMeta/r-pub")));
    await assertFails(getDoc(doc(asUser("bob"), "reviewMeta/r-pub")));
    await assertFails(getDoc(doc(asGuest(), "reviewMeta/r-pub")));
    await assertFails(setDoc(doc(asUser("alice"), "reviewMeta/r-pub"), { uid: "alice" }));
  });

  it("undangan dan klaim gak bisa dibaca atau diubah customer", async () => {
    await assertFails(getDoc(doc(asUser("alice"), "reviewInvites/inv1")));
    await assertFails(getDoc(doc(asGuest(), "reviewInvites/inv1")));
    await assertFails(updateDoc(doc(asUser("alice"), "reviewInvites/inv1"), { status: "active" }));
    await assertFails(updateDoc(doc(asAdmin(), "reviewInvites/inv1"), { status: "revoked" }));
    await assertSucceeds(getDocs(collection(asAdmin(), "reviewInvites")));
    await assertFails(getDoc(doc(asUser("alice"), "inviteClaims/alice")));
    await assertSucceeds(getDoc(doc(asAdmin(), "inviteClaims/alice")));
  });

  it("panel admin bisa baca undangan semua status buat tombol Cabut, client gak bisa bikin atau hapus", async () => {
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      for (const status of ["used", "revoked", "expired-lama"]) await setDoc(doc(db, `reviewInvites/inv-${status}`), { status, label: status });
    });
    const all = await assertSucceeds(getDocs(collection(asAdmin(), "reviewInvites")));
    if (all.size !== 4) throw new Error(`admin harus lihat 4 undangan, dapat ${all.size}`);
    await assertSucceeds(getDocs(query(collection(asAdmin(), "reviewInvites"), where("status", "==", "active"))));
    await assertFails(getDocs(collection(asUser("alice"), "reviewInvites")));
    await assertFails(getDocs(collection(asGuest(), "inviteClaims")));
    await assertFails(setDoc(doc(asAdmin(), "reviewInvites/baru"), { status: "active" }));
    await assertFails(deleteDoc(doc(asAdmin(), "reviewInvites/inv1")));
    await assertFails(deleteDoc(doc(asAdmin(), "inviteClaims/alice")));
    await assertFails(setDoc(doc(asUser("bob"), "inviteClaims/bob"), { inviteId: "inv1" }));
  });

  it("hapus order dari client ditolak, undangan tetap utuh", async () => {
    await assertFails(deleteDoc(doc(asAdmin(), "orders/SNB-1-AAAA")));
    await assertFails(deleteDoc(doc(asUser("alice"), "orders/SNB-1-AAAA")));
    await env.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.firestore();
      await deleteDoc(doc(db, "orders/SNB-1-AAAA"));
      await deleteDoc(doc(db, "reviews/r-pub"));
      await deleteDoc(doc(db, "reviewMeta/r-pub"));
    });
    const invite = await assertSucceeds(getDoc(doc(asAdmin(), "reviewInvites/inv1")));
    if (!invite.exists() || invite.data()?.status !== "active") throw new Error("undangan ikut kehapus");
    const claim = await assertSucceeds(getDoc(doc(asAdmin(), "inviteClaims/alice")));
    if (!claim.exists()) throw new Error("klaim undangan ikut kehapus");
  });

  it("stats ulasan publik tapi read-only", async () => {
    await assertSucceeds(getDoc(doc(asGuest(), "stats/reviews")));
    await assertFails(setDoc(doc(asAdmin(), "stats/reviews"), { count: 99 }));
  });
});

describe("settings", () => {
  it("settings/public dibaca semua, ditulis admin saja", async () => {
    await assertSucceeds(getDoc(doc(asGuest(), "settings/public")));
    await assertFails(setDoc(doc(asUser(), "settings/public"), { acceptDadakan: false }));
    await assertSucceeds(setDoc(doc(asAdmin(), "settings/public"), { acceptDadakan: false }));
  });

  it("settings lain khusus admin", async () => {
    await assertFails(getDoc(doc(asUser(), "settings/private")));
    await assertFails(getDoc(doc(asGuest(), "settings/private")));
    await assertSucceeds(getDoc(doc(asAdmin(), "settings/private")));
  });
});

describe("catalog snapshot", () => {
  it("snapshot katalog cuma dibaca admin dan gak bisa ditulis dari client", async () => {
    await assertSucceeds(getDoc(doc(asAdmin(), "catalog/public")));
    await assertFails(getDoc(doc(asUser(), "catalog/public")));
    await assertFails(getDoc(doc(asGuest(), "catalog/public")));
    await assertFails(setDoc(doc(asAdmin(), "catalog/public"), { version: 2 }));
    await assertFails(setDoc(doc(asAdmin(), "catalog/public~1"), { version: 2 }));
  });
});

describe("queuePlaces", () => {
  it("publik cuma lihat tempat aktif, gak ada yang nulis dari client", async () => {
    await assertSucceeds(getDoc(doc(asGuest(), "queuePlaces/open")));
    await assertFails(getDoc(doc(asGuest(), "queuePlaces/closed")));
    await assertSucceeds(getDocs(query(collection(asGuest(), "queuePlaces"), where("active", "==", true))));
    await assertFails(getDocs(collection(asGuest(), "queuePlaces")));
    await assertSucceeds(getDocs(collection(asAdmin(), "queuePlaces")));
    await assertFails(setDoc(doc(asAdmin(), "queuePlaces/new"), { active: true }));
  });
});

describe("vouchers", () => {
  it("voucher dan pemakaiannya gak bocor ke customer", async () => {
    await assertFails(getDoc(doc(asUser("alice"), "vouchers/HEMAT2K")));
    await assertFails(getDoc(doc(asUser("alice"), "vouchers/HEMAT2K/uses/alice")));
    await assertFails(getDocs(collection(asGuest(), "vouchers")));
    await assertSucceeds(getDoc(doc(asAdmin(), "vouchers/HEMAT2K/uses/alice")));
    await assertFails(setDoc(doc(asAdmin(), "vouchers/NEW"), { active: true }));
  });
});

describe("restaurantRequests", () => {
  it("request yang belum dipublish cuma admin", async () => {
    await assertSucceeds(getDoc(doc(asGuest(), "restaurantRequests/req-pub")));
    await assertFails(getDoc(doc(asGuest(), "restaurantRequests/req-pending")));
    await assertSucceeds(getDoc(doc(asAdmin(), "restaurantRequests/req-pending")));
    await assertFails(setDoc(doc(asUser(), "restaurantRequests/req-new"), { status: "published" }));
  });

  it("vote cuma kebaca sama pemiliknya", async () => {
    await assertSucceeds(getDoc(doc(asUser("alice"), "restaurantRequests/req-pub/votes/alice")));
    await assertFails(getDoc(doc(asUser("alice"), "restaurantRequests/req-pub/votes/bob")));
    await assertFails(setDoc(doc(asUser("alice"), "restaurantRequests/req-pub/votes/alice"), { uid: "alice" }));
  });
});

describe("adminAudit", () => {
  it("log audit cuma bisa dibaca admin dan gak bisa diubah dari client", async () => {
    await assertSucceeds(getDoc(doc(asAdmin(), "adminAudit/a1")));
    await assertFails(getDoc(doc(asUser(), "adminAudit/a1")));
    await assertFails(getDoc(doc(asGuest(), "adminAudit/a1")));
    await assertFails(setDoc(doc(asAdmin(), "adminAudit/a2"), { action: "x" }));
    await assertFails(setDoc(doc(asAdmin(), "adminAudit/a1"), { action: "edit" }));
  });
});

describe("koleksi server-only", () => {
  it("paymentRefs, proofHashes, rateLimits tertutup total", async () => {
    for (const p of ["paymentRefs/x", "proofHashes/x", "rateLimits/x"]) {
      await assertFails(getDoc(doc(asAdmin(), p)));
      await assertFails(setDoc(doc(asAdmin(), p), { a: 1 }));
    }
  });
});
