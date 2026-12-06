import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BATCH_CLOSED_MESSAGE, BATCH_FULL_MESSAGE, batchOrderBlock, effectiveBatch, plainDoc } from "./catalog-data";
import type { Batch } from "./types";

const batch: Batch = { id: "b14", number: 14, name: "Batch 14", shoppingDate: "2026-12-12", deadline: "2026-12-10T18:00", status: "open", capacity: 3, orderCount: 1 };
const jakarta = (local: string) => new Date(`${local}:00+07:00`);

describe("order ditolak setelah deadline atau kapasitas penuh", () => {
  it("batch buka sebelum deadline boleh dipesan", () => {
    assert.equal(batchOrderBlock(batch, jakarta("2026-12-10T17:59")), null);
    assert.equal(batchOrderBlock(batch, jakarta("2026-12-10T18:00")), null);
  });

  it("lewat deadline (waktu Jakarta) ditolak dengan pesan batch tutup", () => {
    assert.equal(batchOrderBlock(batch, jakarta("2026-12-10T18:01")), BATCH_CLOSED_MESSAGE);
    assert.equal(batchOrderBlock(batch, new Date("2026-12-10T11:01:00Z")), BATCH_CLOSED_MESSAGE);
    assert.equal(batchOrderBlock(batch, new Date("2026-12-10T10:59:00Z")), null);
  });

  it("status bukan open ditolak", () => {
    assert.equal(batchOrderBlock({ ...batch, status: "closed" }, jakarta("2026-12-09T10:00")), BATCH_CLOSED_MESSAGE);
    assert.equal(batchOrderBlock(null, jakarta("2026-12-09T10:00")), BATCH_CLOSED_MESSAGE);
  });

  it("orderCount >= capacity ditolak dengan pesan batch penuh", () => {
    assert.equal(batchOrderBlock({ ...batch, orderCount: 2 }, jakarta("2026-12-09T10:00")), null);
    assert.equal(batchOrderBlock({ ...batch, orderCount: 3 }, jakarta("2026-12-09T10:00")), BATCH_FULL_MESSAGE);
    assert.equal(batchOrderBlock({ ...batch, orderCount: 9 }, jakarta("2026-12-09T10:00")), BATCH_FULL_MESSAGE);
  });

  it("kapasitas 0 atau kosong dianggap tanpa batas", () => {
    assert.equal(batchOrderBlock({ ...batch, capacity: 0, orderCount: 99 }, jakarta("2026-12-09T10:00")), null);
  });

  it("bisa pakai string waktu lokal dari UI", () => {
    assert.equal(batchOrderBlock(batch, "2026-12-10T18:01"), BATCH_CLOSED_MESSAGE);
  });

  it("pesan sesuai permintaan", () => {
    assert.equal(BATCH_CLOSED_MESSAGE, "Yah, batch ini udah tutup. Cek batch berikutnya ya");
    assert.equal(BATCH_FULL_MESSAGE, "Batch ini udah penuh");
  });

  it("UI menganggap batch open yang lewat deadline sebagai closed", () => {
    assert.equal(effectiveBatch(batch, "2026-12-10T18:01").status, "closed");
    assert.equal(effectiveBatch(batch, "2026-12-10T17:00").status, "open");
  });

  it("deadline Timestamp dari Firestore diubah ke waktu lokal", () => {
    const ts = { toDate: () => new Date("2026-12-10T11:00:00Z"), seconds: 0, nanoseconds: 0 };
    const doc = plainDoc<Batch>("b1", { deadline: ts, status: "open", capacity: 0 });
    assert.equal(doc.deadline, "2026-12-10T18:00");
  });
});
