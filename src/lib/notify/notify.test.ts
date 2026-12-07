import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { alreadyNotified, escapeHtml, formatNotifyMessage, notifyTarget, parseNotifySettings, type NotifyEvent, type NotifyEventType } from "./messages";
import { createNotifier, parseChatIds, type NotifierDeps } from "./telegram";

const TOKEN = "123456:SECRET-test-token";
const SITE = "https://shopandbite.test";

type Call = { url: string; body: { chat_id: string; text: string; parse_mode: string } };

function okFetch(calls: Call[]): typeof fetch {
  return async (input, init) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body)) });
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };
}

function hangingFetch(): typeof fetch {
  return (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(init.signal?.reason ?? new DOMException("aborted", "AbortError")));
    });
}

class MarkerStore {
  docs = new Map<string, Record<string, { ref: string }>>();

  claim = async (event: NotifyEvent) => {
    const target = notifyTarget(event);
    const path = `${target.collection}/${target.id}`;
    const notifiedAt = this.docs.get(path) ?? {};
    if (alreadyNotified(notifiedAt, target)) return false;
    this.docs.set(path, { ...notifiedAt, [target.key]: { ref: target.ref } });
    return true;
  };
}

function setup(overrides: Partial<NotifierDeps> = {}, disabled: NotifyEventType[] = []) {
  const calls: Call[] = [];
  const logs: Record<string, unknown>[] = [];
  const markers = new MarkerStore();
  const notifier = createNotifier({
    env: { token: TOKEN, chatIds: "111, -222", siteUrl: SITE },
    fetch: okFetch(calls),
    isEnabled: async (type) => !disabled.includes(type),
    claim: markers.claim,
    log: (entry) => logs.push(entry),
    ...overrides,
  });
  return { calls, logs, markers, notifier };
}

const orderEvent: NotifyEvent = {
  type: "order",
  orderId: "SNB-12-ABCD",
  customerName: "Budi Santoso",
  total: 187500,
  restaurants: [
    { name: "Mie Gacoan", qty: 3 },
    { name: "Kopi Kenangan", qty: 2 },
  ],
  delivery: "courier",
  batch: "Batch #12 · Jumat",
};

const proofEvent: NotifyEvent = {
  type: "proof",
  orderId: "SNB-12-ABCD",
  proofKey: "proofs/SNB-12-ABCD/1765000000000.jpg",
  total: 187500,
  paymentMethod: "Transfer BCA",
  check: { status: "mismatch", reasons: ["Nominal di bukti Rp180.000, harusnya Rp187.500"] },
};

const cancelEvent: NotifyEvent = { type: "cancel", orderId: "SNB-12-ABCD", requestedAt: "2026-12-06T10:00:00", reason: "Salah pilih menu", paymentStatus: "Lunas" };
const reviewEvent: NotifyEvent = { type: "review", reviewId: "order_SNB-12-ABCD", rating: 4, text: "Enak banget, pengiriman cepat!" };
const requestEvent: NotifyEvent = { type: "request", requestId: "ig_warungenak", name: "Warung Enak", instagram: "warungenak" };

describe("notifyAdmin sends a Telegram message for each event", () => {
  const cases: [NotifyEvent, string[]][] = [
    [orderEvent, ["🛍️ <b>Order baru #SNB-12-ABCD</b>", "Nama: Budi Santoso", "Rp187.500", "• Mie Gacoan: 3 item", "• Kopi Kenangan: 2 item", "Metode: Diantar", "Batch: Batch #12 · Jumat", `${SITE}/admin/orders?open=SNB-12-ABCD`]],
    [proofEvent, ["💸 <b>Bukti bayar masuk #SNB-12-ABCD</b>", "Rp187.500", "Metode bayar: Transfer BCA", "⚠️", "Nominal di bukti", `${SITE}/admin/orders?open=SNB-12-ABCD`]],
    [cancelEvent, ["🚫 <b>Minta batal #SNB-12-ABCD</b>", "Alasan: Salah pilih menu", "Status bayar: Lunas", `${SITE}/admin/orders?open=SNB-12-ABCD`]],
    [reviewEvent, ["⭐ <b>Ulasan baru</b>", "4/5", "Enak banget", `${SITE}/admin/reviews`]],
    [requestEvent, ["📍 <b>Request resto</b>", "Nama: Warung Enak", "IG: @warungenak", `${SITE}/admin/requests`]],
  ];

  for (const [event, expected] of cases) {
    it(`${event.type}`, async () => {
      const { calls, notifier } = setup();
      assert.equal(await notifier.notify(event), "sent");
      assert.equal(calls.length, 2);
      assert.deepEqual(
        calls.map((c) => c.body.chat_id),
        ["111", "-222"],
      );
      for (const call of calls) {
        assert.equal(call.url, `https://api.telegram.org/bot${TOKEN}/sendMessage`);
        assert.equal(call.body.parse_mode, "HTML");
        for (const part of expected) assert.ok(call.body.text.includes(part), `missing "${part}" in:\n${call.body.text}`);
      }
    });
  }

  it("shows each pre-check icon and a no-check variant", () => {
    const icons = { match: "✅", mismatch: "⚠️", needs_review: "⚠️", unreadable: "❌", duplicate: "🔁" } as const;
    for (const [status, icon] of Object.entries(icons)) {
      const text = formatNotifyMessage({ ...proofEvent, check: { status: status as keyof typeof icons, reasons: [] } } as NotifyEvent, SITE);
      assert.ok(text.includes(`Pra-cek: ${icon}`));
    }
    assert.ok(!formatNotifyMessage({ ...proofEvent, check: null } as NotifyEvent, SITE).includes("Pra-cek"));
  });

  it("shows pickup and omits the link without a valid site URL", () => {
    const text = formatNotifyMessage({ ...orderEvent, delivery: "pickup" } as NotifyEvent, undefined);
    assert.ok(text.includes("Metode: Ambil sendiri"));
    assert.ok(!text.includes("<a href"));
    assert.ok(!formatNotifyMessage(orderEvent, "not-a-url").includes("<a href"));
  });
});

describe("Telegram failures never break the main flow", () => {
  async function createOrder(db: Map<string, unknown>, notify: (e: NotifyEvent) => Promise<unknown>) {
    db.set("SNB-12-ABCD", { total: 187500 });
    await notify(orderEvent);
    return { status: 201 };
  }

  it("keeps the order when Telegram returns an error", async () => {
    const db = new Map<string, unknown>();
    const { notifier, logs } = setup({ fetch: async () => new Response(JSON.stringify({ ok: false, description: "Bad Request: chat not found" }), { status: 400 }) });
    const res = await createOrder(db, notifier.notify);
    assert.equal(res.status, 201);
    assert.ok(db.has("SNB-12-ABCD"));
    assert.equal(logs.length, 1);
    assert.deepEqual(logs[0].reasons, ["http_400", "http_400"]);
  });

  it("keeps the order when the network fails", async () => {
    const db = new Map<string, unknown>();
    const { notifier, logs } = setup({
      fetch: async () => {
        throw new TypeError("fetch failed");
      },
    });
    assert.equal(await notifier.notify(orderEvent), "failed");
    assert.equal((await createOrder(db, notifier.notify)).status, 201);
    assert.deepEqual(logs[0].reasons, ["network", "network"]);
  });

  it("gives up after the timeout", async () => {
    const { notifier, logs } = setup({ fetch: hangingFetch(), timeoutMs: 30 });
    const started = Date.now();
    assert.equal(await notifier.notify(orderEvent), "failed");
    assert.ok(Date.now() - started < 2000);
    assert.deepEqual(logs[0].reasons, ["timeout", "timeout"]);
  });

  it("does not throw when settings or the marker store fail", async () => {
    const broken = setup({
      isEnabled: async () => {
        throw new Error("firestore down");
      },
    });
    assert.equal(await broken.notifier.notify(orderEvent), "failed");
    const brokenClaim = setup({
      claim: async () => {
        throw new Error("firestore down");
      },
    });
    assert.equal(await brokenClaim.notifier.notify(orderEvent), "failed");
  });

  it("skips quietly when env is missing", async () => {
    for (const env of [{}, { token: TOKEN }, { chatIds: "111" }, { token: " ", chatIds: "111" }]) {
      const { notifier, calls, logs } = setup({ env });
      assert.equal(await notifier.notify(orderEvent), "unconfigured");
      assert.equal(calls.length, 0);
      assert.equal(logs.length, 0);
    }
  });

  it("logs no token or personal data", async () => {
    const { notifier, logs } = setup({ fetch: async () => new Response("{}", { status: 500 }) });
    await notifier.notify(orderEvent);
    await notifier.notify(cancelEvent);
    const text = JSON.stringify(logs);
    for (const secret of [TOKEN, "SECRET", "Budi", "Salah pilih", "api.telegram.org"]) assert.ok(!text.includes(secret), `log leaked ${secret}`);
  });
});

describe("no duplicate notifications", () => {
  it("sends each event once", async () => {
    const { notifier, calls } = setup();
    for (const event of [orderEvent, proofEvent, cancelEvent, reviewEvent, requestEvent]) {
      assert.equal(await notifier.notify(event), "sent");
      assert.equal(await notifier.notify(event), "duplicate");
    }
    assert.equal(calls.length, 5 * 2);
  });

  it("dedupes concurrent calls for the same event", async () => {
    const { notifier, calls } = setup();
    const results = await Promise.all([notifier.notify(orderEvent), notifier.notify(orderEvent)]);
    assert.deepEqual([...results].sort(), ["duplicate", "sent"]);
    assert.equal(calls.length, 2);
  });

  it("notifies again for a new proof upload or a new cancel request", async () => {
    const { notifier, markers } = setup();
    await notifier.notify(proofEvent);
    assert.equal(await notifier.notify({ ...proofEvent, proofKey: "proofs/SNB-12-ABCD/1765000099999.png" } as NotifyEvent), "sent");
    await notifier.notify(cancelEvent);
    assert.equal(await notifier.notify({ ...cancelEvent, requestedAt: "2026-12-07T09:00:00" } as NotifyEvent), "sent");
    assert.deepEqual(Object.keys(markers.docs.get("orders/SNB-12-ABCD") ?? {}).sort(), ["cancel", "proof"]);
  });

  it("keeps order, proof and cancel markers separate", async () => {
    const { notifier } = setup();
    assert.equal(await notifier.notify(orderEvent), "sent");
    assert.equal(await notifier.notify(proofEvent), "sent");
    assert.equal(await notifier.notify(cancelEvent), "sent");
  });

  it("matches markers only for the same ref", () => {
    const target = notifyTarget(proofEvent);
    assert.equal(alreadyNotified(undefined, target), false);
    assert.equal(alreadyNotified({ proof: { ref: "other" } }, target), false);
    assert.equal(alreadyNotified({ proof: { ref: target.ref } }, target), true);
    assert.equal(alreadyNotified({ order: { ref: target.ref } }, target), false);
  });
});

describe("event toggles", () => {
  it("skips disabled events without marking them", async () => {
    const { notifier, calls, markers } = setup({}, ["proof", "review"]);
    assert.equal(await notifier.notify(proofEvent), "disabled");
    assert.equal(await notifier.notify(reviewEvent), "disabled");
    assert.equal(await notifier.notify(orderEvent), "sent");
    assert.equal(calls.length, 2);
    assert.equal(markers.docs.get("orders/SNB-12-ABCD")?.proof, undefined);
    assert.equal(markers.docs.has("reviewMeta/order_SNB-12-ABCD"), false);
  });

  it("defaults every event to on and respects explicit false", () => {
    assert.deepEqual(parseNotifySettings(undefined).events, { order: true, dadakan: true, prioritas: true, antri: true, proof: true, cancel: true, review: true, request: true, complete: true, rejoin: true, shortage: true });
    assert.deepEqual(parseNotifySettings({ events: { proof: false, review: "no", order: true } }).events, { order: true, dadakan: true, prioritas: true, antri: true, proof: false, cancel: true, review: true, request: true, complete: true, rejoin: true, shortage: true });
  });
});

describe("HTML escaping", () => {
  it("escapes special characters", () => {
    assert.equal(escapeHtml(`<b>Tom & "Jerry"</b>`), "&lt;b&gt;Tom &amp; &quot;Jerry&quot;&lt;/b&gt;");
  });

  it("escapes user text in every message", async () => {
    const evil = `<script>alert("x")</script> & <a href="x">`;
    const { notifier, calls } = setup();
    await notifier.notify({ ...orderEvent, customerName: evil, restaurants: [{ name: evil, qty: 1 }], batch: evil } as NotifyEvent);
    await notifier.notify({ ...proofEvent, paymentMethod: evil, check: { status: "mismatch", reasons: [evil] } } as NotifyEvent);
    await notifier.notify({ ...cancelEvent, reason: evil } as NotifyEvent);
    await notifier.notify({ ...reviewEvent, text: evil } as NotifyEvent);
    await notifier.notify({ ...requestEvent, name: evil, instagram: evil } as NotifyEvent);
    assert.equal(calls.length, 10);
    for (const { body } of calls) {
      assert.ok(!body.text.includes("<script>"), body.text);
      assert.ok(!body.text.includes(`<a href="x">`), body.text);
      assert.ok(body.text.includes("&lt;script&gt;"), body.text);
      const tags = body.text.match(/<\/?[a-z]+[^>]*>/g) ?? [];
      for (const tag of tags) assert.match(tag, /^<\/?b>$|^<a href="https:\/\/shopandbite\.test\/[^"]*">$|^<\/a>$/);
    }
  });

  it("escapes the order id inside the admin link", () => {
    const text = formatNotifyMessage({ ...orderEvent, orderId: `x"><b>` } as NotifyEvent, SITE);
    assert.ok(!text.includes(`x"><b>`));
  });
});

describe("config and test message", () => {
  it("parses chat ids", () => {
    assert.deepEqual(parseChatIds(" 111 ,-100222,,abc, 111, @mychannel "), ["111", "-100222", "@mychannel"]);
    assert.deepEqual(parseChatIds(undefined), []);
  });

  it("sends a test message", async () => {
    const { notifier, calls } = setup();
    assert.deepEqual(await notifier.sendTest(), { ok: true, sent: 2 });
    assert.ok(calls[0].body.text.includes("Notif tes"));
  });

  it("reports test failures without leaking the token", async () => {
    const { notifier } = setup({ fetch: async () => new Response(JSON.stringify({ description: "Unauthorized" }), { status: 401 }) });
    const result = await notifier.sendTest();
    assert.equal(result.ok, false);
    if (!result.ok) {
      assert.ok(result.error.includes("HTTP 401"));
      assert.ok(result.error.includes("Unauthorized"));
      assert.ok(!result.error.includes(TOKEN));
    }
    const missing = setup({ env: {} });
    const res = await missing.notifier.sendTest();
    assert.equal(res.ok, false);
  });
});

describe("pesan order prioritas, jasa antri, dan kekurangan bayar", () => {
  it("prioritas nampilin jam antar, total, item per resto, peringatan jam buka, link, dan batas konfirmasi", () => {
    const text = formatNotifyMessage(
      { type: "prioritas", orderId: "SNB-11207-ABCD", customerName: "Nadia", total: 75000, deliverBy: "2026-12-07T15:00", confirmBy: "2026-12-07T11:00", priorityFee: 15000, hoursUnknown: ["Bolu Bakar"], restaurants: [{ name: "Bolu Bakar", items: [{ name: "Keju", qty: 2 }] }], delivery: "courier" },
      "https://shopandbite.test",
    );
    assert.match(text, /🚀 <b>Order prioritas #SNB-11207-ABCD<\/b>/);
    assert.match(text, /15:00/);
    assert.match(text, /Rp75\.000/);
    assert.match(text, /2× Keju/);
    assert.match(text, /Jam buka belum diisi: Bolu Bakar/);
    assert.match(text, /Konfirmasi sebelum/);
    assert.match(text, /admin\/orders\?open=SNB-11207-ABCD/);
    assert.equal(notifyTarget({ type: "prioritas", orderId: "X" } as NotifyEvent).key, "prioritas");
  });

  it("jasa antri nampilin tempat, tanggal, jam datang, jumlah orang, pre-order, total", () => {
    const text = formatNotifyMessage(
      { type: "antri", orderId: "SNB-21207-ABCD", customerName: "Nadia", placeName: "Tji Laki 9", date: "2026-12-12", arrivalTime: "10:30", people: 4, total: 90000, confirmBy: "2026-12-07T13:00", preOrder: [{ name: "Bolu Potong", qty: 1, modifiers: "Cinnamon" }] },
      "https://shopandbite.test",
    );
    assert.match(text, /🧍 <b>Jasa antri baru #SNB-21207-ABCD<\/b>/);
    assert.match(text, /Tji Laki 9/);
    assert.match(text, /10:30/);
    assert.match(text, /Jumlah orang: 4/);
    assert.match(text, /1× Bolu Potong \(Cinnamon\)/);
    assert.match(text, /Rp90\.000/);
    assert.doesNotMatch(text, /Resto custom/);
  });

  it("jasa antri resto custom diberi badge dan instagram", () => {
    const event = { type: "antri", orderId: "SNB-21210-WXYZ", customerName: "Rina", placeName: "Bakmi <GM>", customPlace: { instagram: "bakmigm" }, date: "2026-12-10", arrivalTime: "18:00", people: 4, total: 55000, confirmBy: "2026-12-07T13:00", preOrder: [] } as NotifyEvent;
    const text = formatNotifyMessage(event, "https://shopandbite.test");
    assert.match(text, /🏷️ <b>Resto custom<\/b> · IG @bakmigm/);
    assert.match(text, /Bakmi &lt;GM&gt;/);
  });

  it("bukti kekurangan bayar diberi label", () => {
    const text = formatNotifyMessage({ type: "proof", orderId: "SNB-1-ABCD", proofKey: "k", total: 8000, paymentMethod: "BCA", check: null, label: "Kekurangan bayar" });
    assert.match(text, /Jenis: <b>Kekurangan bayar<\/b>/);
    assert.match(text, /Nominal: <b>Rp8\.000<\/b>/);
  });
});

describe("notif pakai label sesuai jenis order", () => {
  it("minta batal dan bukti bayar jasa antri pakai status antri", () => {
    const cancel = formatNotifyMessage({ ...cancelEvent, orderType: "Jasa antri", statusLabel: "Terjadwal" } as NotifyEvent, SITE);
    assert.ok(cancel.includes("Order: Jasa antri · Terjadwal"));
    assert.ok(!cancel.includes("dibelanjakan"));
    const proof = formatNotifyMessage({ ...proofEvent, orderType: "Jasa antri", statusLabel: "Menunggu verifikasi" } as NotifyEvent, SITE);
    assert.ok(proof.includes("Order: Jasa antri · Menunggu verifikasi"));
  });
});
