import { rupiah } from "./format";
import type { PaymentSettings } from "./types";

export type OrderChoiceKey = "batch" | "dadakan" | "prioritas";

export type OrderChoice = { key: OrderChoiceKey; title: string; when: string; payment: string; fee: string; open: boolean };

export function orderChoices(settings: Pick<PaymentSettings, "dadakan" | "prioritas">): OrderChoice[] {
  const { dadakan, prioritas } = settings;
  return [
    { key: "batch", title: "Ikut batch", when: "Belanja sesuai jadwal batch", payment: "Bayar langsung setelah checkout", fee: "Biaya jasa biasa", open: true },
    { key: "dadakan", title: "Order dadakan", when: "Pilih tanggal belanja sendiri", payment: "Admin konfirmasi dulu, baru bayar", fee: "Biaya jasa biasa", open: dadakan.acceptDadakan },
    {
      key: "prioritas",
      title: "Order prioritas",
      when: `Pilih tanggal & jam antar (minimal ${prioritas.minLeadHours} jam dari order, selama resto buka)`,
      payment: "Admin konfirmasi dulu, baru bayar",
      fee: `Biaya jasa + biaya prioritas ${rupiah(prioritas.fee)}/order`,
      open: prioritas.acceptPrioritas,
    },
  ];
}

export function orderChoiceSummary(choice: OrderChoice) {
  return `${choice.when} · ${choice.payment.charAt(0).toLowerCase()}${choice.payment.slice(1)} · ${choice.fee.charAt(0).toLowerCase()}${choice.fee.slice(1)}`;
}

export function orderChoice(settings: Pick<PaymentSettings, "dadakan" | "prioritas">, key: OrderChoiceKey) {
  return orderChoices(settings).find((c) => c.key === key)!;
}
