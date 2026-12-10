import { test } from "node:test";
import assert from "node:assert/strict";
import { clearCelebrate, countdownParts, countFrame, jakartaMs, markCelebrate, newlyDone, queueTicket, readSeenSteps, shouldCelebrate, writeSeenSteps } from "./motion-utils";

function memory() {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

test("countdown dipecah per digit dua angka dan berhenti di nol", () => {
  assert.deepEqual(countdownParts(((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000), { days: "02", hours: "03", minutes: "04", seconds: "05", done: false });
  assert.deepEqual(countdownParts(-5000), { days: "00", hours: "00", minutes: "00", seconds: "00", done: true });
  assert.equal(countdownParts(500 * 86400_000).days, "99");
});

test("deadline WIB dibaca sebagai +07:00", () => {
  assert.equal(jakartaMs("2026-12-11T19:00"), Date.parse("2026-12-11T12:00:00Z"));
  assert.equal(jakartaMs("bukan tanggal"), null);
});

test("nomor tiket antri berputar 001 sampai 999", () => {
  assert.equal(queueTicket(12), "A-012");
  assert.equal(queueTicket(999), "A-999");
  assert.equal(queueTicket(1000), "A-001");
  assert.equal(queueTicket(0), "A-999");
});

test("count-up mulai dari nol dan berakhir tepat di target", () => {
  assert.equal(countFrame(5, 0, 1), "0.0");
  assert.equal(countFrame(5, 1, 1), "5.0");
  assert.equal(countFrame(128, 2, 0), "128");
});

test("langkah timeline yang baru tercapai", () => {
  assert.deepEqual([...newlyDone(null, ["created", "payment"])], ["payment"]);
  assert.deepEqual([...newlyDone(["created"], ["created", "payment", "shopping"])], ["payment", "shopping"]);
  assert.deepEqual([...newlyDone(["created", "payment"], ["created", "payment"])], []);
  assert.deepEqual([...newlyDone(null, [])], []);
});

test("confetti cuma sekali per order dan aman kalau storage error", () => {
  const s = memory();
  assert.equal(shouldCelebrate(s, "SB-1"), false);
  markCelebrate(s, "SB-1");
  assert.equal(shouldCelebrate(s, "SB-2"), false);
  assert.equal(shouldCelebrate(s, "SB-1"), true);
  clearCelebrate(s);
  assert.equal(shouldCelebrate(s, "SB-1"), false);
  const broken = { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); }, removeItem: () => { throw new Error("x"); } };
  assert.doesNotThrow(() => markCelebrate(broken, "SB-1"));
  assert.equal(shouldCelebrate(broken, "SB-1"), false);
  assert.equal(shouldCelebrate(null, "SB-1"), false);
});

test("langkah timeline yang sudah dilihat disimpan per order", () => {
  const s = memory();
  assert.equal(readSeenSteps(s, "SB-1"), null);
  writeSeenSteps(s, "SB-1", ["created"]);
  assert.deepEqual(readSeenSteps(s, "SB-1"), ["created"]);
  s.setItem("snb-timeline:SB-2", "{rusak");
  assert.equal(readSeenSteps(s, "SB-2"), null);
});
