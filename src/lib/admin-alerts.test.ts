import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { adminTitle, alertMessage, diffAlerts, needsActionCount, readSoundPref, snapshotOrders, SOUND_KEY, writeSoundPref } from "./admin-alerts";
import type { Order } from "./types";

type O = Pick<Order, "id" | "status" | "paymentStatus" | "cancelRequest" | "proof">;

function order(id: string, patch: Partial<O> = {}): O {
  return { id, status: "pending-confirmation", paymentStatus: "unpaid", cancelRequest: null, proof: null, ...patch };
}

const proof = (key: string) => ({ key, contentType: "image/jpeg", uploadedAt: "2026-12-06T10:00:00" });

describe("needsActionCount", () => {
  it("counts awaiting proofs and pending cancels once per order", () => {
    const orders = [
      order("A", { paymentStatus: "proof-submitted" }),
      order("B", { paymentStatus: "verification" }),
      order("C", { cancelRequest: { reason: "x", requestedAt: "", status: "pending" } }),
      order("D", { paymentStatus: "verification", cancelRequest: { reason: "x", requestedAt: "", status: "pending" } }),
      order("E", { paymentStatus: "paid" }),
      order("F", { paymentStatus: "verification", status: "cancelled" }),
      order("G", { cancelRequest: { reason: "x", requestedAt: "", status: "rejected" } }),
    ];
    assert.equal(needsActionCount(orders), 4);
  });

  it("formats the tab title", () => {
    assert.equal(adminTitle(3), "(3) Admin · Shop and Bite");
    assert.equal(adminTitle(0), "Admin · Shop and Bite");
  });
});

describe("diffAlerts", () => {
  it("detects new orders and new or replaced proofs", () => {
    const prev = snapshotOrders([order("A"), order("B", { proof: proof("k1") })]);
    const next = [order("A", { proof: proof("a1") }), order("B", { proof: proof("k2") }), order("C"), order("D", { proof: proof("d1") })];
    const { newOrders, newProofs } = diffAlerts(prev, next);
    assert.deepEqual(newOrders.map((o) => o.id), ["C", "D"]);
    assert.deepEqual(newProofs.map((o) => o.id), ["A", "B", "D"]);
  });

  it("ignores unchanged orders", () => {
    const list = [order("A", { proof: proof("k1") }), order("B")];
    const result = diffAlerts(snapshotOrders(list), list);
    assert.equal(alertMessage(result), null);
  });

  it("builds a short message", () => {
    assert.equal(alertMessage({ newOrders: [order("SNB-1-AAAA")], newProofs: [] }), "Order baru #SNB-1-AAAA");
    assert.equal(alertMessage({ newOrders: [order("A"), order("B")], newProofs: [order("C")] }), "2 order baru · Bukti bayar masuk #C");
    assert.equal(alertMessage({ newOrders: [], newProofs: [order("A"), order("B")] }), "2 bukti bayar masuk");
  });
});

describe("sound preference", () => {
  it("defaults on and persists off", () => {
    const data = new Map<string, string>();
    const storage = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
    assert.equal(readSoundPref(storage), true);
    writeSoundPref(storage, false);
    assert.equal(data.get(SOUND_KEY), "off");
    assert.equal(readSoundPref(storage), false);
  });

  it("survives a broken storage", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    assert.equal(readSoundPref(broken), true);
    assert.doesNotThrow(() => writeSoundPref(broken, false));
    assert.equal(readSoundPref(null), true);
  });
});
