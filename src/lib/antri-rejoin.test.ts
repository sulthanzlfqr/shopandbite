import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ANTRI_TERMS_VERSION, antriTerms, decideRejoin, DEFAULT_CALLED_TEMPLATE, DEFAULT_REMINDER_TEMPLATE, fillTemplate, parseAntriSettings, queueNotifyUpdate, queueStatusUpdate, queueTemplateVars, rejoinSecondsLeft, requestRejoin, validateAntriSettings } from "./antri";
import { antriStage } from "./order-status";
import { formatNotifyMessage, notifyTarget } from "./notify/messages";
import type { Order, OrderQueue } from "./types";

const ms = (iso: string) => Date.parse(`${iso}:00+07:00`);
const FORFEIT = "2026-12-07T12:00";

function queue(over: Partial<OrderQueue> = {}): OrderQueue {
  return { placeId: "tji", placeName: "Tji Laki 9", queueName: "Nadia", whatsapp: "6281311223344", date: "2026-12-07", arrivalTime: "12:30", people: 3, status: "forfeited", forfeitedAt: FORFEIT, weekend: false, preOrder: [], preOrderTotal: 0, termsVersion: ANTRI_TERMS_VERSION, ...over };
}

function order(over: Partial<Order> = {}, q: Partial<OrderQueue> = {}): Order {
  return {
    id: "SNB-21207-ABCD",
    createdAt: "2026-12-06T10:00",
    customerId: "u1",
    customerName: "Budi",
    whatsapp: "6281311223344",
    delivery: "pickup",
    batchId: "",
    orderType: "antri",
    confirmation: { status: "accepted" },
    queue: queue(q),
    queueFee: 55000,
    restaurantIds: [],
    items: [],
    subtotal: 0,
    jastipTotal: 0,
    deliveryFee: 0,
    total: 55000,
    paymentMethod: { type: "qris" },
    status: "completed",
    paymentStatus: "paid",
    ...over,
  };
}

describe("hangus mencatat waktu", () => {
  it("forfeitedAt diisi saat status jadi hangus", () => {
    const res = queueStatusUpdate(order({ status: "processing" }, { status: "queueing", forfeitedAt: undefined }), "forfeited", { by: "admin", now: FORFEIT });
    assert.ok("patch" in res);
    assert.equal((res.patch.queue as OrderQueue).forfeitedAt, FORFEIT);
    assert.equal(res.patch.status, "completed");
  });
});

describe("minta masuk antrian lagi", () => {
  it("dalam 5 menit diterima dan tercatat pending", () => {
    const res = requestRejoin(order(), "u1", 5, "2026-12-07T12:03", ms("2026-12-07T12:03"));
    assert.ok("patch" in res);
    assert.deepEqual(res.request, { forfeitedAt: FORFEIT, requestedAt: "2026-12-07T12:03", status: "pending" });
    assert.equal(rejoinSecondsLeft(order(), 5, ms("2026-12-07T12:03")), 120);
  });

  it("lewat 5 menit ditolak dan tombol hilang", () => {
    const res = requestRejoin(order(), "u1", 5, "2026-12-07T12:06", ms("2026-12-07T12:06"));
    assert.deepEqual(res, { status: 410, error: "Batas 5 menit buat minta masuk antrian lagi udah lewat." });
    assert.equal(rejoinSecondsLeft(order(), 5, ms("2026-12-07T12:06")), 0);
    assert.equal(rejoinSecondsLeft(order(), 10, ms("2026-12-07T12:06")), 240);
  });

  it("cuma pemilik, cuma kalau hangus, dan gak bisa dobel", () => {
    assert.equal((requestRejoin(order(), "u2", 5, "2026-12-07T12:01", ms("2026-12-07T12:01")) as { status: number }).status, 404);
    assert.equal((requestRejoin(order({ status: "processing" }, { status: "queueing" }), "u1", 5, "2026-12-07T12:01", ms("2026-12-07T12:01")) as { status: number }).status, 409);
    const pending = order({}, { rejoinRequest: { forfeitedAt: FORFEIT, requestedAt: "2026-12-07T12:01", status: "pending" } });
    assert.deepEqual(requestRejoin(pending, "u1", 5, "2026-12-07T12:02", ms("2026-12-07T12:02")), { status: 409, error: "Permintaan kamu lagi dicek admin." });
    assert.equal(rejoinSecondsLeft(pending, 5, ms("2026-12-07T12:02")), 0);
  });

  it("admin masukin lagi kalau permintaan dibuat dalam batas waktu", () => {
    const pending = order({}, { rejoinRequest: { forfeitedAt: FORFEIT, requestedAt: "2026-12-07T12:04", status: "pending" } });
    const res = decideRejoin(pending, { approve: true, minutes: 5, by: "admin", now: "2026-12-07T12:20" });
    assert.ok("patch" in res);
    assert.equal(res.patch.status, "processing");
    const q = res.patch.queue as OrderQueue;
    assert.equal(q.status, "queueing");
    assert.equal(q.rejoinRequest?.status, "approved");
    assert.equal(antriStage({ ...pending, status: "processing", queue: q }), "queueing");
  });

  it("admin tolak tetap hangus", () => {
    const pending = order({}, { rejoinRequest: { forfeitedAt: FORFEIT, requestedAt: "2026-12-07T12:04", status: "pending" } });
    const res = decideRejoin(pending, { approve: false, minutes: 5, by: "admin", now: "2026-12-07T12:20" });
    assert.ok("patch" in res);
    assert.equal(res.patch.status, undefined);
    const q = res.patch.queue as OrderQueue;
    assert.equal(q.status, "forfeited");
    assert.equal(q.rejoinRequest?.status, "rejected");
  });

  it("admin gak bisa masukin lagi permintaan yang lewat batas atau tanpa permintaan", () => {
    const late = order({}, { rejoinRequest: { forfeitedAt: FORFEIT, requestedAt: "2026-12-07T12:09", status: "pending" } });
    assert.equal((decideRejoin(late, { approve: true, minutes: 5, by: "a", now: "2026-12-07T12:10" }) as { status: number }).status, 409);
    assert.equal((decideRejoin(order(), { approve: true, minutes: 5, by: "a", now: "2026-12-07T12:10" }) as { status: number }).status, 409);
  });

  it("notif telegram dengan link admin", () => {
    const event = { type: "rejoin" as const, orderId: "SNB-21207-ABCD", requestedAt: "2026-12-07T12:03", placeName: "Tji Laki 9", queueName: "Nadia" };
    const text = formatNotifyMessage(event, "https://x.test");
    assert.match(text, /🔁 <b>Minta masuk antrian lagi #SNB-21207-ABCD<\/b>/);
    assert.match(text, /https:\/\/x\.test\/admin\/orders\?open=SNB-21207-ABCD/);
    assert.equal(notifyTarget(event).ref, "2026-12-07T12:03");
  });
});

describe("pengingat WA", () => {
  it("template diisi placeholder", () => {
    const vars = queueTemplateVars({ customerName: "Budi", queue: queue() });
    const text = fillTemplate(DEFAULT_REMINDER_TEMPLATE, vars);
    assert.equal(text, "Halo kak Budi! Dari Shop and Bite nih 👋 Antrian atas nama Nadia di Tji Laki 9 kira-kira 30 menit lagi dipanggil. Yuk siap-siap jalan ke sana ya, biar gak hangus. Kalau ada kendala, kabarin kami di sini.");
    assert.equal(fillTemplate(DEFAULT_CALLED_TEMPLATE, vars), "Kak Budi, antrian atas nama Nadia di Tji Laki 9 udah dipanggil sekarang! Langsung ke meja/kasir ya. Kalau belum sampai, kabarin kami secepatnya.");
    assert.equal(fillTemplate("{nama} {nama antrian} {tempat} jam {jam} {nama}", vars), "Budi Nadia Tji Laki 9 jam 12:30 Budi");
  });

  it("waktu klik dicatat sesuai status", () => {
    const queueing = order({ status: "processing" }, { status: "queueing" });
    const res = queueNotifyUpdate(queueing, "reminder", "2026-12-07T11:50");
    assert.ok("patch" in res);
    assert.equal((res.patch.queue as OrderQueue).reminderSentAt, "2026-12-07T11:50");
    assert.equal((queueNotifyUpdate(queueing, "called", "x") as { status: number }).status, 409);
    const called = order({ status: "processing" }, { status: "called" });
    const res2 = queueNotifyUpdate(called, "called", "2026-12-07T12:00");
    assert.ok("patch" in res2);
    assert.equal((res2.patch.queue as OrderQueue).calledNotifiedAt, "2026-12-07T12:00");
  });

  it("pengaturan template dan batas menit", () => {
    const s = parseAntriSettings({});
    assert.equal(s.rejoinMinutes, 5);
    assert.equal(s.reminderTemplate, DEFAULT_REMINDER_TEMPLATE);
    assert.deepEqual(validateAntriSettings({ rejoinMinutes: 10, reminderTemplate: "  Halo {nama}, siap-siap ya  " }), { antriRejoinMinutes: 10, antriReminderTemplate: "Halo {nama}, siap-siap ya" });
    assert.ok("error" in validateAntriSettings({ calledTemplate: "pendek" }));
    assert.ok("error" in validateAntriSettings({ rejoinMinutes: 0 }));
    assert.equal(parseAntriSettings({ antriRejoinMinutes: 8, antriCalledTemplate: "Halo {nama} dipanggil!" }).calledTemplate, "Halo {nama} dipanggil!");
  });
});

describe("ketentuan antri poin 6", () => {
  it("menyebut batas minta masuk lagi dan versi naik", () => {
    const terms = antriTerms();
    assert.equal(terms[5], "Kalau kamu gak jadi datang, terlambat, atau antrian udah dipanggil tapi kamu belum ada, antrian hangus dan gak bisa direfund. Kalau kamu udah hampir sampai, kamu bisa minta masuk antrian lagi maksimal 5 menit setelah status hangus, tergantung kondisi di resto.");
    assert.equal(ANTRI_TERMS_VERSION, "2026-12-07-antri");
  });
});
