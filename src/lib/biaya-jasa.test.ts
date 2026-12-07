import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { feeLabel, feeRuleSummary } from "./fees";
import { TERMS, TERMS_VERSION } from "./terms";
import { VOUCHER_TYPE_LABEL, describeVoucher } from "./vouchers";
import { WA_PLACEHOLDERS } from "./wa-templates";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    return statSync(full).isDirectory() ? files(full) : /\.(ts|tsx)$/.test(name) ? [full] : [];
  });
}

describe("istilah biaya jasa", () => {
  it("gak ada 'fee jastip' tersisa di tampilan mana pun", () => {
    const src = path.resolve(__dirname, "..");
    const offenders = files(src).filter((f) => !f.endsWith(".test.ts") && /fee jastip|jastip fee/i.test(readFileSync(f, "utf8")));
    assert.deepEqual(offenders.map((f) => path.relative(src, f)), []);
  });

  it("kartu menu dan detail resto pakai 'Biaya jasa'", () => {
    assert.equal(feeLabel({ jastipFee: 10000, feeUnit: "pcs" }), "Biaya jasa Rp10.000/pcs");
    assert.equal(feeRuleSummary({ feeRule: { amount: 10000, unit: "pcs" } }), "Biaya jasa Rp10.000/pcs");
  });

  it("ketentuan pakai 'biaya jasa' dan versinya naik", () => {
    assert.equal(TERMS_VERSION, "2026-12-08-biaya-jasa");
    const harga = TERMS.find((t) => t.title.startsWith("Harga"));
    assert.equal(harga?.title, "Harga & biaya jasa.");
    assert.ok(harga?.body.includes("Biaya jasa dihitung per satuan"));
  });

  it("voucher dan placeholder WA pakai 'biaya jasa'", () => {
    assert.equal(VOUCHER_TYPE_LABEL["free-fee"], "Gratis biaya jasa");
    assert.equal(describeVoucher({ type: "percent", value: 10, maxDiscount: null }), "10% biaya jasa");
    assert.equal(WA_PLACEHOLDERS.find((p) => p.key === "fee")?.label, "Biaya jasa");
  });
});
