import type { BankAccount } from "./types";

export const CONTACT = {
  whatsapp: "6285111337566",
  whatsappDisplay: "+62 851-1133-7566",
  instagram: "shopandbite",
  ownerInstagram: "pujeeth._",
  developerCredit: "_hibob67",
};

export const SITE_INTRO = "Jajan favorit Bandung, kamu tinggal pilih, kami yang beliin.";

export const SHIPPING_BADGE = "Kirim dalam & luar kota Bandung";

export const instagramUrl = (handle: string) => `https://instagram.com/${handle}`;

export const SHIPPING_NOTE = "Ongkir dibayar langsung ke kurir/ekspedisi, gak termasuk total pembayaran.";

export const DEFAULT_BANK_ACCOUNTS: BankAccount[] = [
  { code: "seabank", name: "SeaBank", accountNumber: "901643878319", accountName: "Putri Julietha" },
  { code: "bca", name: "BCA", accountNumber: "2802465841", accountName: "Putri Julietha" },
  { code: "bni", name: "BNI", accountNumber: "1487363213", accountName: "Putri Julietha" },
];

export const BANK_COLORS: Record<string, { color: string; textColor: string }> = {
  seabank: { color: "#FF6B00", textColor: "#FFFFFF" },
  bca: { color: "#0060AF", textColor: "#FFFFFF" },
  bni: { color: "#F15A23", textColor: "#FFFFFF" },
  mandiri: { color: "#003D79", textColor: "#FFC627" },
  bri: { color: "#00529C", textColor: "#FFFFFF" },
};

export const LEGACY_EWALLET_NAMES: Record<string, string> = {
  gopay: "GoPay",
  ovo: "OVO",
  dana: "DANA",
  shopeepay: "ShopeePay",
};
