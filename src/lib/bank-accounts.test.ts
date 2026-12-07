import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fixTemplateText, planBankAccounts } from "./migrations/bank-accounts";
import { bankAccountLines } from "./format";
import { DEFAULT_BANK_ACCOUNTS } from "./config";

describe("rekening Putri Julietha", () => {
  it("default rekening: SeaBank, BCA, BNI a.n. Putri Julietha per baris", () => {
    assert.equal(bankAccountLines(DEFAULT_BANK_ACCOUNTS), "SeaBank 901643878319 a.n. Putri Julietha\nBCA 2802465841 a.n. Putri Julietha\nBNI 1487363213 a.n. Putri Julietha");
  });

  it("data settings yang benar gak diubah", () => {
    const plan = planBankAccounts({ bankAccounts: DEFAULT_BANK_ACCOUNTS, waTemplates: {}, recipientNames: ["Putri Julietha"] });
    assert.equal(plan.bankAccounts, null);
    assert.equal(plan.waTemplates, null);
    assert.equal(plan.recipientNames, null);
  });

  it("nama pemilik salah dibetulin, rekening lain dibiarkan", () => {
    const plan = planBankAccounts({
      bankAccounts: [
        { code: "seabank", name: "SeaBank", accountNumber: "901643878319", accountName: "Shop and Bite" },
        { code: "bca", name: "BCA", accountNumber: "2802465841", accountName: "Putri Julietha" },
        { code: "jago", name: "Bank Jago", accountNumber: "1111122222", accountName: "Orang Lain" },
      ],
      waTemplates: {},
      recipientNames: [],
    });
    assert.deepEqual(plan.bankAccounts?.map((b) => `${b.code}:${b.accountName}`), ["seabank:Putri Julietha", "bca:Putri Julietha", "jago:Orang Lain", "bni:Putri Julietha"]);
    assert.ok(plan.changes.some((c) => c.includes('"Shop and Bite" → "Putri Julietha"')));
    assert.ok(plan.changes.some((c) => c.startsWith("tambah BNI")));
    assert.equal(plan.kept.length, 1);
    assert.deepEqual(plan.recipientNames, ["Putri Julietha"]);
  });

  it("template custom yang nulis rekening manual diganti {rekening}", () => {
    const text = "Halo {nama}\nTransfer ke:\n• BCA 2802465841 a.n. Shop and Bite\n• SeaBank 901643878319 a.n. Shop and Bite\nMakasih";
    assert.equal(fixTemplateText(text), "Halo {nama}\nTransfer ke:\n{rekening}\nMakasih");
    assert.equal(fixTemplateText("Transfer ke:\n{rekening}\natau QRIS"), "Transfer ke:\n{rekening}\natau QRIS");
    const plan = planBankAccounts({ bankAccounts: DEFAULT_BANK_ACCOUNTS, waTemplates: { "a-order-accepted": text, "a-refund-done": "Refund {nominal} udah ditransfer" }, recipientNames: ["putri julietha"] });
    assert.equal(plan.templateChanges.length, 1);
    assert.equal(plan.waTemplates?.["a-refund-done"], "Refund {nominal} udah ditransfer");
  });
});
