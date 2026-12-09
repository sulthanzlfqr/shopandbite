import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { batchState, batchStateText, joinBatchText, NO_BATCH_DADAKAN_TEXT, NO_BATCH_TEXT, restaurantBatchLabel } from "./batch-status";
import { formatDay } from "./format";
import type { Batch } from "./types";

const open: Batch = { id: "b1", number: 1, name: "Weekend Hunt", shoppingDate: "2026-12-19", deadline: "2026-12-18T21:00", status: "open", capacity: 50, restaurantIds: [] };
const later: Batch = { ...open, id: "b2", number: 2, name: "Hunt Akhir Tahun", shoppingDate: "2026-12-27", deadline: "2026-12-26T21:00", status: "closed" };
const past: Batch = { ...open, id: "b0", number: 0, name: "Hunt Lama", shoppingDate: "2026-11-01", deadline: "2026-10-31T21:00", status: "closed" };

describe("status batch bersama", () => {
  it("batch buka sebelum deadline: nama, tanggal belanja, dan order sebelum deadline", () => {
    const state = batchState([past, open, later], "2026-12-15T10:00");
    assert.equal(state.kind, "open");
    const text = batchStateText(state, { acceptDadakan: true });
    assert.equal(text, `Batch #1 · Weekend Hunt lagi buka · belanja ${formatDay("2026-12-19")} · order sebelum ${formatDay("2026-12-18T21:00")} 21:00 WIB`);
    assert.equal(restaurantBatchLabel(state), "Batch berikutnya");
  });

  it("batch buka setelah deadline: masih bisa ikut", () => {
    const state = batchState([open], "2026-12-18T22:00");
    assert.deepEqual(state, { kind: "open", batch: open, deadlinePassed: true });
    assert.ok(batchStateText(state, { acceptDadakan: false }).endsWith("· masih bisa ikut"));
  });

  it("belum tahu jam (render server) dianggap sebelum deadline", () => {
    const state = batchState([open], null);
    assert.equal(state.kind === "open" && state.deadlinePassed, false);
  });

  it("gak ada batch buka tapi ada yang dijadwalkan: Batch berikutnya", () => {
    const state = batchState([past, later], "2026-12-15T10:00");
    assert.equal(state.kind, "next");
    assert.equal(batchStateText(state, { acceptDadakan: true }), `Batch berikutnya: Batch #2 · Hunt Akhir Tahun · ${formatDay("2026-12-27")}`);
  });

  it("batch tutup yang tanggal belanjanya lewat gak dihitung", () => {
    const state = batchState([past], "2026-12-15T10:00");
    assert.equal(state.kind, "none");
    assert.equal(restaurantBatchLabel(state), "Belum ada batch");
  });

  it("gak ada batch sama sekali: arahkan ke order dadakan kalau dibuka", () => {
    const state = batchState([], "2026-12-15T10:00");
    assert.deepEqual(state, { kind: "none" });
    assert.equal(batchStateText(state, { acceptDadakan: true }), "Belum ada batch yang buka. Kamu tetap bisa order dadakan.");
    assert.equal(batchStateText(state, { acceptDadakan: true }), NO_BATCH_DADAKAN_TEXT);
    assert.equal(batchStateText(state, { acceptDadakan: false }), NO_BATCH_TEXT);
  });

  it("label pilihan batch di checkout dan kartu menu pakai format yang sama", () => {
    assert.equal(joinBatchText(open), `Ikut Weekend Hunt · belanja ${formatDay("2026-12-19")}`);
  });
});
