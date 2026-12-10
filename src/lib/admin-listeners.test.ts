import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { mergeOrders } from "./data/order-merge";
import type { Order } from "./types";

const ROOT = path.resolve(__dirname, "../..");
const read = (rel: string) => readFileSync(path.join(ROOT, rel), "utf8");

describe("listener panel admin", () => {
  it("panel admin gak memasang listener ke seluruh katalog", () => {
    const catalog = read("src/lib/data/catalog.ts");
    assert.doesNotMatch(catalog, /collection\(db, name\)/);
    assert.doesNotMatch(catalog, /collection\(db, "(restaurants|products)"\)/);
    assert.match(catalog, /collection\(db, "batches"\), where\("status", "in"/);
    const provider = read("src/lib/admin-provider.tsx");
    assert.doesNotMatch(provider, /useLiveCatalog/);
    const orders = read("src/lib/data/orders.ts");
    assert.match(orders, /where\("status", "not-in"/);
  });

  it("listener dilepas saat unmount dan gak dibuat ulang karena dependency yang berubah tiap render", () => {
    const catalog = read("src/lib/data/catalog.ts");
    assert.match(catalog, /return \(\) => \{\s*off\(\);\s*offBatches\(\);\s*\};\s*\}, \[enabled\]\);/);
    const orders = read("src/lib/data/orders.ts");
    assert.match(orders, /\}, \[enabled\]\);/);
    assert.doesNotMatch(orders, /\}, \[enabled, notify\]\);/);
  });

  it("riwayat pesanan digabung dengan pesanan aktif, data aktif menang", () => {
    const o = (id: string, createdAt: string, status: string) => ({ id, createdAt, status }) as Order;
    const active = new Map([["A", o("A", "2026-12-09T10:00:00", "processing")]]);
    const history = new Map([
      ["A", o("A", "2026-12-09T10:00:00", "completed")],
      ["B", o("B", "2026-12-10T10:00:00", "completed")],
    ]);
    const list = mergeOrders(active, history);
    assert.deepEqual(list.map((x) => [x.id, x.status]), [["B", "completed"], ["A", "processing"]]);
  });
});
