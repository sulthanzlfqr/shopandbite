import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { digitsOnly, inputText, numberError, parseNumberText, textOfValue, valueOfText } from "./number-input";

function typeSequence(start: string, edits: string[], thousands: boolean) {
  let text = start;
  const seen: string[] = [];
  for (const raw of edits) {
    text = inputText(raw, thousands);
    seen.push(text);
  }
  return { text, seen };
}

describe("NumberInput", () => {
  it("bisa hapus semua digit sampai kosong, termasuk angka 0 terakhir", () => {
    const start = textOfValue(25000, true);
    assert.equal(start, "25.000");
    const { text, seen } = typeSequence(start, ["25.00", "2.50", "25", "2", ""], true);
    assert.deepEqual(seen, ["2.500", "250", "25", "2", ""]);
    assert.equal(text, "");
    assert.equal(valueOfText(text), null);
  });

  it("bisa ketik ulang setelah dikosongkan", () => {
    const { text } = typeSequence("", ["1", "15", "150", "1.5000"], true);
    assert.equal(text, "15.000");
    assert.equal(valueOfText(text), 15000);
  });

  it("paste 'Rp 25.000' jadi 25000", () => {
    assert.equal(inputText("Rp 25.000", true), "25.000");
    assert.equal(valueOfText("Rp 25.000"), 25000);
    assert.equal(digitsOnly("Rp25.000,00"), "25000");
  });

  it("nilai 0 valid kalau min 0", () => {
    assert.equal(inputText("0", true), "0");
    assert.equal(valueOfText("0"), 0);
    assert.deepEqual(parseNumberText("0", { min: 0 }), { value: 0 });
    assert.equal(textOfValue(0, true), "0");
  });

  it("nol di depan dibuang", () => {
    assert.equal(inputText("0005", false), "5");
    assert.equal(inputText("05.000", true), "5.000");
  });

  it("cuma terima digit", () => {
    assert.equal(inputText("12a-3", false), "123");
    assert.equal(inputText("-5", false), "5");
  });

  it("kosong saat simpan berarti wajib diisi, kecuali opsional", () => {
    assert.deepEqual(parseNumberText("", { min: 0 }), { error: "Wajib diisi" });
    assert.deepEqual(parseNumberText("", { min: 1, required: false }), { value: null });
  });

  it("validasi min dan max", () => {
    assert.equal(numberError(0, { min: 1 }), "Minimal 1");
    assert.equal(numberError(25, { max: 20 }), "Maksimal 20");
    assert.equal(numberError(500, { min: 1000 }, true), "Minimal Rp1.000");
    assert.equal(numberError(10, { min: 1, max: 20 }), null);
  });

  it("tanpa pemisah ribuan buat angka biasa", () => {
    assert.equal(inputText("1234", false), "1234");
    assert.equal(textOfValue(1234, false), "1234");
  });
});
