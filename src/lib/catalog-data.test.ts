import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BATCH_CLOSED_MESSAGE, BATCH_FULL_MESSAGE, batchOrderBlock, plainDoc } from "./catalog-data";
import { BATCH_STILL_OPEN, batchDeadlineNote, batchIsOpen } from "./batch-availability";
import type { Batch } from "./types";

const batch: Batch = { id: "b14", number: 14, name: "Batch 14", shoppingDate: "2026-12-12", deadline: "2026-12-10T18:00", status: "open", capacity: 3, orderCount: 1 };

describe("batch tetap bisa diikuti selama status open", () => {
  it("batch open boleh dipesan, sebelum maupun sesudah deadline", () => {
    assert.equal(batchOrderBlock(batch), null);
    assert.equal(batchIsOpen(batch), true);
  });

  it("status bukan open ditolak (admin menutup manual)", () => {
    assert.equal(batchOrderBlock({ ...batch, status: "closed" }), BATCH_CLOSED_MESSAGE);
    assert.equal(batchOrderBlock({ ...batch, status: "completed" }), BATCH_CLOSED_MESSAGE);
    assert.equal(batchOrderBlock(null), BATCH_CLOSED_MESSAGE);
    assert.equal(batchIsOpen({ ...batch, status: "closed" }), false);
  });

  it("orderCount >= capacity ditolak dengan pesan batch penuh", () => {
    assert.equal(batchOrderBlock({ ...batch, orderCount: 2 }), null);
    assert.equal(batchOrderBlock({ ...batch, orderCount: 3 }), BATCH_FULL_MESSAGE);
    assert.equal(batchOrderBlock({ ...batch, orderCount: 9 }), BATCH_FULL_MESSAGE);
  });

  it("kapasitas 0 atau kosong dianggap tanpa batas", () => {
    assert.equal(batchOrderBlock({ ...batch, capacity: 0, orderCount: 99 }), null);
  });

  it("tampilan: sebelum deadline 'Order sebelum', sesudah deadline 'Masih bisa ikut batch ini'", () => {
    assert.deepEqual(batchDeadlineNote(batch, "2026-12-10T17:59"), { kind: "before", deadline: "2026-12-10T18:00" });
    assert.deepEqual(batchDeadlineNote(batch, "2026-12-10T18:00"), { kind: "before", deadline: "2026-12-10T18:00" });
    assert.deepEqual(batchDeadlineNote(batch, "2026-12-10T18:01"), { kind: "after" });
    assert.equal(batchDeadlineNote({ ...batch, status: "closed" }, "2026-12-10T18:01"), null);
    assert.equal(BATCH_STILL_OPEN, "Masih bisa ikut batch ini");
  });

  it("pesan sesuai permintaan", () => {
    assert.equal(BATCH_CLOSED_MESSAGE, "Yah, batch ini udah tutup. Cek batch berikutnya ya");
    assert.equal(BATCH_FULL_MESSAGE, "Batch ini udah penuh");
  });

  it("deadline Timestamp dari Firestore diubah ke waktu lokal", () => {
    const ts = { toDate: () => new Date("2026-12-10T11:00:00Z"), seconds: 0, nanoseconds: 0 };
    const doc = plainDoc<Batch>("b1", { deadline: ts, status: "open", capacity: 0 });
    assert.equal(doc.deadline, "2026-12-10T18:00");
  });
});
