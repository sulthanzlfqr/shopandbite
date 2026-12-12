import { orderTaxTotal, taxRowsFor } from "./tax";
import { DEFAULT_CALLED_TEMPLATE, DEFAULT_REJOIN_MINUTES, DEFAULT_REMINDER_TEMPLATE } from "./antri";
import { DEFAULT_BANK_ACCOUNTS } from "./config";
import { bankAccountLines, OWNER_WHATSAPP, paymentMethodLabel, rupiah } from "./format";
import { ORDER_TYPE_LABEL, orderTypeOf, scheduledDateOf } from "./dadakan";
import { cheaperRefundTotal, fulfilledQtyOf, outstandingCharges, shortageOf, stockRefundTotal } from "./price-adjust";
import { shortageHandling } from "./shortage";
import { siteUrl } from "./site-url";
import { oneLine } from "./restaurant-notes";
import type { Batch, Order, PaymentSettings } from "./types";

export type WaAudience = "customer" | "admin";

export const WA_PLACEHOLDERS = [
  { key: "sapaan", label: "Selamat pagi/siang/sore/malam (jam WIB)", sample: "Selamat siang" },
  { key: "nama", label: "Nama customer", sample: "Rina" },
  { key: "orderId", label: "Nomor pesanan", sample: "SNB-14-AB12" },
  { key: "jenisOrder", label: "Jenis pesanan", sample: "Batch #14" },
  { key: "ringkasanItem", label: "Daftar item per resto", sample: "*Toko Roti Merak*\n• 2x Roti Merak Keju\n• 1x Latte (Dingin, Less ice)" },
  { key: "subtotal", label: "Subtotal menu", sample: "Rp93.000" },
  { key: "fee", label: "Biaya jasa", sample: "Rp25.000" },
  { key: "ppn", label: "PPN (kalau harga resto belum termasuk PPN)", sample: "Rp10.300" },

  { key: "biayaPrioritas", label: "Biaya prioritas / jasa antri", sample: "Rp30.000" },
  { key: "potongan", label: "Potongan voucher", sample: "Rp5.000" },
  { key: "total", label: "Total pembayaran", sample: "Rp113.000" },
  { key: "metodeBayar", label: "Metode bayar", sample: "Transfer BCA" },
  { key: "rekening", label: "Daftar rekening dari menu Pembayaran", sample: bankAccountLines(DEFAULT_BANK_ACCOUNTS) },
  { key: "batasBayar", label: "Batas pembayaran", sample: "Jum, 18 Des 2026 · 21:00" },
  { key: "tanggalBelanja", label: "Tanggal belanja / jadwal", sample: "Sab, 19 Des 2026" },
  { key: "jamAntar", label: "Jam antar (prioritas)", sample: "14:00" },
  { key: "alamat", label: "Alamat kirim / info pengambilan", sample: "Jl. Merdeka No. 1, Bandung" },
  { key: "linkPesanan", label: "Link halaman pesanan", sample: "https://shopandbite.id/account/orders/SNB-14-AB12" },
  { key: "alasan", label: "Alasan", sample: "Nominal transfer gak sesuai" },
  { key: "nominal", label: "Nominal refund / tagihan", sample: "Rp38.000" },
  { key: "kurir", label: "Kurir", sample: "GoSend" },
  { key: "resi", label: "Nomor resi", sample: "GK-123456" },
  { key: "linkLacak", label: "Link lacak", sample: "https://gojek.link/lacak" },
  { key: "tempat", label: "Tempat antri", sample: "Tji Laki 9" },
  { key: "namaAntrian", label: "Nama di antrian", sample: "Rina" },
  { key: "jamDatang", label: "Perkiraan jam datang", sample: "10:30" },
  { key: "jumlahOrang", label: "Jumlah orang", sample: "2" },
  { key: "kekurangan", label: "Daftar item yang kurang", sample: "• Roti Merak Keju: dapat 1 dari 3 (refund 2× Rp76.000)" },
  { key: "infoRefund", label: "Info refund (kalau sudah bayar)", sample: "Refund sebesar Rp113.000 akan kami proses, mohon kirim nomor rekening dan nama pemilik rekening." },
  { key: "menitMasukLagi", label: "Batas menit minta masuk antrian lagi", sample: "5" },
  { key: "opsiPengganti", label: "Pilihan varian pengganti (stok habis)", sample: "\n   • Roti Merak Coklat Rp38.000 (harga sama)\n   • Roti Merak Pandan Rp42.000 (+Rp4.000)" },
  { key: "nominalRefund", label: "Nominal refund item yang habis", sample: "Rp76.000" },
  { key: "batasJawab", label: "Batas jawab customer", sample: "14:45 WIB" },
  { key: "namaBatch", label: "Nama batch baru", sample: "Batch #15 · Weekend Hunt" },
  { key: "linkToko", label: "Link toko", sample: "https://shopandbite.id" },
] as const;

export type WaPlaceholder = (typeof WA_PLACEHOLDERS)[number]["key"];
export type WaVars = Partial<Record<WaPlaceholder, string>>;

export const WA_SIGNATURE = "Terima kasih 🙏\nAdmin Shop and Bite";
const SIGN = `\n\n${WA_SIGNATURE}`;

type Def = { id: string; label: string; audience: WaAudience; text: string };

const def = (id: string, label: string, audience: WaAudience, text: string): Def => ({ id, label, audience, text });

export const WA_TEMPLATES = [
  def("c-confirm-payment", "Konfirmasi pesanan setelah upload bukti", "customer", "Halo Admin Shop and Bite 👋\nAku mau konfirmasi pesanan:\n\n*No. pesanan:* {orderId}\n*Nama:* {nama}\n*Jenis:* {jenisOrder}\n\n{ringkasanItem}\n\n*Total:* {total}\n*Pembayaran:* {metodeBayar}\nBukti bayar udah aku upload di website ya.\n\nDetail: {linkPesanan}"),
  def("c-proof-failed", "Gagal upload bukti", "customer", "Halo Admin, aku gagal upload bukti bayar untuk pesanan *{orderId}* atas nama {nama} (total {total}). Bukti transfernya aku kirim di chat ini ya. Detail: {linkPesanan}"),
  def("c-cancel-request", "Ajukan pembatalan", "customer", "Halo Admin, aku mau mengajukan pembatalan pesanan *{orderId}* atas nama {nama}.\nAlasan: {alasan}\nPengajuannya udah aku kirim di website. Detail: {linkPesanan}"),
  def("c-ask-order", "Tanya pesanan", "customer", "Halo Admin Shop and Bite 👋\nAku mau tanya soal pesanan *{orderId}* atas nama {nama}.\n*Jenis:* {jenisOrder}\n*Total:* {total}\n\nDetail: {linkPesanan}"),
  def("c-ask-flex", "Tanya order dadakan / prioritas", "customer", "Halo Admin Shop and Bite 👋\nAku mau tanya soal {jenisOrder} *{orderId}* atas nama {nama}.\n*Jadwal:* {tanggalBelanja}\n*Diantar sebelum:* {jamAntar}\n\nDetail: {linkPesanan}"),
  def("c-ask-urgent", "Tanya order dadakan sebelum pesan", "customer", "Halo Admin Shop and Bite 👋\nAku mau tanya soal order dadakan / prioritas. Bisa dibantu cek jadwal yang tersedia?"),
  def("c-antri", "Tanya jasa antri", "customer", "Halo Admin Shop and Bite 👋\nAku mau tanya soal jasa antri *{orderId}*.\n*Tempat:* {tempat}\n*Nama antrian:* {namaAntrian}\n*Jadwal:* {tanggalBelanja}, datang {jamDatang}\n*Jumlah orang:* {jumlahOrang}\n\nDetail: {linkPesanan}"),
  def("c-rejoin", "Minta masuk antrian lagi", "customer", "Halo Admin, aku udah hampir sampai di *{tempat}*. Mohon antrian atas nama *{namaAntrian}* ({orderId}) dimasukin lagi ya. Permintaannya udah aku kirim di website.\n\nDetail: {linkPesanan}"),
  def("c-extra-charge", "Kirim bukti kekurangan bayar", "customer", "Halo Admin, aku mau kirim bukti kekurangan bayar pesanan *{orderId}* atas nama {nama} sebesar *{nominal}* lewat chat ini ya.\n\nDetail: {linkPesanan}"),
  def("c-complete-problem", "Ada masalah dengan pesanan", "customer", "Halo Admin, pesanan *{orderId}* atas nama {nama} udah aku terima tapi ada kendala:\n\n(tulis kendalanya di sini)\n\nDetail: {linkPesanan}"),
  def("c-general", "Chat umum", "customer", "Halo Admin Shop and Bite 👋\nAku mau tanya soal jastip dong."),
  def("a-order-accepted", "Order diterima", "admin", "{sapaan} Kak {nama} 😊\nPesanan *{orderId}* ({jenisOrder}) sudah kami konfirmasi.\n*Jadwal:* {tanggalBelanja}\n*Diantar sebelum:* {jamAntar}\n\n*Total pembayaran:* {total}\nSilakan transfer ke:\n{rekening}\natau scan QRIS di halaman pesanan.\n\nMohon selesaikan pembayaran sebelum *{batasBayar}* dan upload bukti bayar di: {linkPesanan}" + SIGN),
  def("a-order-rejected", "Order ditolak", "admin", "{sapaan} Kak {nama}, mohon maaf pesanan *{orderId}* ({jenisOrder}) belum bisa kami proses.\nAlasan: {alasan}\nKakak bisa pesan lagi di jadwal lain lewat website ya. Mohon maaf atas ketidaknyamanannya." + SIGN),
  def("a-payment-reminder", "Pengingat pembayaran", "admin", "{sapaan} Kak {nama}, kami mau mengingatkan pesanan *{orderId}* dengan total *{total}* belum dibayar.\nBatas pembayaran *{batasBayar}*, setelah itu pesanan otomatis batal.\nUpload bukti bayar di: {linkPesanan}" + SIGN),
  def("a-payment-verified", "Pembayaran terverifikasi", "admin", "{sapaan} Kak {nama} ✅\nPembayaran pesanan *{orderId}* sebesar *{total}* sudah kami terima dan verifikasi.\n*Jadwal:* {tanggalBelanja}\n*Diantar sebelum:* {jamAntar}\nKami akan kabari lagi saat pesanan diproses. Status bisa dipantau di: {linkPesanan}" + SIGN),
  def("a-proof-rejected", "Bukti bayar ditolak", "admin", "{sapaan} Kak {nama}, bukti bayar untuk pesanan *{orderId}* belum bisa kami verifikasi.\nAlasan: {alasan}\nMohon upload ulang bukti yang sesuai (nominal *{total}*) di: {linkPesanan}" + SIGN),
  def("a-shopping-started", "Mulai belanja", "admin", "{sapaan} Kak {nama} 🛍️\nPesanan *{orderId}* sedang kami belanjakan hari ini. Kalau ada menu yang habis, kami akan langsung kabari Kakak." + SIGN),
  def("a-stock-ask", "Stok habis, minta pilihan", "admin", "{sapaan} Kak {nama}, mohon maaf untuk pesanan *{orderId}*, menu berikut stoknya habis/kurang hari ini:\n{kekurangan}\nKakak mau pilih yang mana?\n1. Ganti varian lain{opsiPengganti}\n2. Refund untuk item tersebut ({nominalRefund})\nMohon balas chat ini ya, kami tunggu sampai {batasJawab}. Kalau belum ada balasan, kami proses refund.\nTerima kasih 🙏\nAdmin Shop and Bite"),
  def("a-shortage", "Stok kurang / ganti varian", "admin", "{sapaan} Kak {nama}, kami mau info soal pesanan *{orderId}*:\n{kekurangan}\nPenanganannya sudah kami catat di halaman pesanan: {linkPesanan}\nKalau Kakak mau pilihan lain, balas chat ini ya." + SIGN),
  def("a-extra-charge", "Tagihan tambahan", "admin", "{sapaan} Kak {nama}, untuk pesanan *{orderId}* ada penggantian varian yang harganya lebih tinggi, jadi ada kekurangan pembayaran *{nominal}*.\nSilakan transfer ke:\n{rekening}\nlalu upload buktinya di: {linkPesanan}" + SIGN),
  def("a-refund-processing", "Refund diproses", "admin", "{sapaan} Kak {nama}, refund untuk pesanan *{orderId}* sebesar *{nominal}* sedang kami proses.\nMohon balas chat ini dengan nomor rekening dan nama pemilik rekening kalau belum pernah dikirim." + SIGN),
  def("a-refund-done", "Refund selesai", "admin", "{sapaan} Kak {nama}, refund untuk pesanan *{orderId}* sebesar *{nominal}* sudah kami transfer.\nMohon dicek ya, kalau belum masuk balas chat ini." + SIGN),
  def("a-ready-to-ship", "Siap dikirim", "admin", "{sapaan} Kak {nama} 📦\nPesanan *{orderId}* sudah selesai kami belanjakan dan sedang dikemas untuk dikirim. Nomor resi dan link lacak kami kirim begitu kurir jalan.\nStatus bisa dipantau di: {linkPesanan}" + SIGN),
  def("a-shipped", "Pesanan dikirim", "admin", "{sapaan} Kak {nama} 🚚\nPesanan *{orderId}* sudah dikirim.\n*Kurir:* {kurir}\n*No. resi:* {resi}\n{linkLacak}\nOngkir dibayar langsung ke kurir ya. Kalau pesanan sudah sampai, mohon klik *Pesanan selesai* di: {linkPesanan}" + SIGN),
  def("a-ready-pickup", "Siap diambil", "admin", "{sapaan} Kak {nama}, pesanan *{orderId}* sudah siap diambil.\nLokasi & jam pengambilan: {alamat}\nSetelah diambil, mohon klik *Pesanan selesai* di: {linkPesanan}" + SIGN),
  def("a-completed-review", "Pesanan selesai + minta ulasan", "admin", "{sapaan} Kak {nama}, terima kasih sudah jajan lewat Shop and Bite 💕\nKalau berkenan, boleh bantu kasih ulasan jujurnya di sini ya: {linkPesanan}\nSampai ketemu di batch berikutnya!\n\nAdmin Shop and Bite"),
  def("a-cancel-approved", "Pembatalan disetujui", "admin", "{sapaan} Kak {nama}, pengajuan pembatalan pesanan *{orderId}* sudah kami setujui.\n{infoRefund}" + SIGN),
  def("a-cancel-rejected", "Pembatalan ditolak", "admin", "{sapaan} Kak {nama}, mohon maaf pengajuan pembatalan pesanan *{orderId}* belum bisa kami setujui.\nAlasan: {alasan}" + SIGN),
  def("a-antri-scheduled", "Jasa antri terjadwal", "admin", "{sapaan} Kak {nama}, antrian atas nama *{namaAntrian}* di *{tempat}* untuk {jumlahOrang} orang sudah terjadwal pada {tanggalBelanja}, perkiraan datang {jamDatang}. Kami akan kabari saat mulai antri dan saat giliran sudah dekat." + SIGN),
  def("a-antri-reminder", "Jasa antri: 30 menit lagi", "admin", "{sapaan} Kak {nama} 👋\nAntrian atas nama *{namaAntrian}* di *{tempat}* kira-kira *30 menit lagi* dipanggil. Yuk siap-siap jalan ke sana ya, biar gak hangus.\nKalau ada kendala, kabari kami di sini." + SIGN),
  def("a-antri-called", "Jasa antri: giliran dipanggil", "admin", "Kak {nama}, antrian atas nama *{namaAntrian}* di *{tempat}* *sudah dipanggil sekarang*! Langsung ke meja/kasir ya.\nKalau belum sampai, kabari kami secepatnya." + SIGN),
  def("a-antri-forfeited", "Jasa antri hangus", "admin", "Kak {nama}, mohon maaf antrian atas nama *{namaAntrian}* di *{tempat}* hangus karena sudah dipanggil tapi Kakak belum ada di lokasi. Kalau Kakak sudah hampir sampai, Kakak bisa minta masuk antrian lagi di halaman pesanan maksimal {menitMasukLagi} menit dari sekarang: {linkPesanan}\n\nAdmin Shop and Bite"),
  def("a-antri-rejoin-approved", "Masuk antrian lagi disetujui", "admin", "Kak {nama}, nama *{namaAntrian}* sudah kami masukkan lagi ke antrian di *{tempat}*. Mohon segera ke lokasi ya.\n\nAdmin Shop and Bite"),
  def("a-batch-new", "Info batch baru", "admin", "{sapaan} Kak {nama} 👋\nBatch baru *{namaBatch}* sudah dibuka!\n*Belanja:* {tanggalBelanja}\n*Pesan sebelum:* {batasBayar}\nCek menunya di: {linkToko}" + SIGN),
] as const satisfies readonly Def[];

export type WaTemplateId = (typeof WA_TEMPLATES)[number]["id"];

export const WA_TEMPLATE_IDS = WA_TEMPLATES.map((t) => t.id) as WaTemplateId[];
export const WA_TEMPLATE_LIMITS = { min: 10, max: 1500 } as const;
export const WA_PICKUP_LIMIT = 300;
export const MAX_SUMMARY_ITEMS = 8;

export function templateDef(id: WaTemplateId) {
  return WA_TEMPLATES.find((t) => t.id === id)!;
}

export function isWaTemplateId(v: unknown): v is WaTemplateId {
  return typeof v === "string" && (WA_TEMPLATE_IDS as string[]).includes(v);
}

const LEGACY_ANTRI: Partial<Record<WaTemplateId, { field: "reminderTemplate" | "calledTemplate"; fallback: string }>> = {
  "a-antri-reminder": { field: "reminderTemplate", fallback: DEFAULT_REMINDER_TEMPLATE },
  "a-antri-called": { field: "calledTemplate", fallback: DEFAULT_CALLED_TEMPLATE },
};

function legacyAntri(text: string) {
  return text.split("{nama antrian}").join("{namaAntrian}").split("{jam}").join("{jamDatang}");
}

type TemplateSettings = Partial<Pick<PaymentSettings, "waTemplates">> & { antri?: Partial<Pick<PaymentSettings["antri"], "reminderTemplate" | "calledTemplate">> };

export function templateText(id: WaTemplateId, settings?: TemplateSettings | null) {
  const custom = settings?.waTemplates?.[id];
  if (custom) return custom;
  const legacy = LEGACY_ANTRI[id];
  const old = legacy ? settings?.antri?.[legacy.field] : undefined;
  if (legacy && old && old !== legacy.fallback) return legacyAntri(old);
  return templateDef(id).text;
}

export function placeholdersIn(text: string) {
  return Array.from(text.matchAll(/\{([^{}\n]+)\}/g), (m) => m[1]);
}

const KNOWN = new Set<string>(WA_PLACEHOLDERS.map((p) => p.key));

export function validateWaTemplates(raw: unknown): Record<string, string> | { error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { error: "Template gak valid." };
  const out: Record<string, string> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (!isWaTemplateId(id)) return { error: `Template ${id} gak dikenal.` };
    if (value === null || value === "") continue;
    if (typeof value !== "string") return { error: `Isi template ${templateDef(id).label} gak valid.` };
    const text = value.replace(/\r\n/g, "\n").trim();
    if (text.length < WA_TEMPLATE_LIMITS.min || text.length > WA_TEMPLATE_LIMITS.max) return { error: `Template ${templateDef(id).label} harus ${WA_TEMPLATE_LIMITS.min}–${WA_TEMPLATE_LIMITS.max} karakter.` };
    const unknown = placeholdersIn(text).filter((p) => !KNOWN.has(p));
    if (unknown.length) return { error: `Placeholder {${unknown[0]}} di template ${templateDef(id).label} gak dikenal.` };
    if (text !== templateDef(id).text) out[id] = text;
  }
  return out;
}

export function parseWaTemplates(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    if (isWaTemplateId(id) && typeof value === "string" && value.trim()) out[id] = value;
  }
  return out;
}

export function validatePickupInfo(raw: unknown): string | { error: string } {
  if (raw === null || raw === undefined) return "";
  if (typeof raw !== "string") return { error: "Info pengambilan gak valid." };
  const text = raw.trim();
  if (text.length > WA_PICKUP_LIMIT) return { error: `Info pengambilan maksimal ${WA_PICKUP_LIMIT} karakter.` };
  return text;
}

export function normalizeWhatsapp(raw: string | null | undefined) {
  const digits = (raw ?? "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("62")) return digits;
  if (digits.startsWith("0")) return `62${digits.slice(1)}`;
  if (digits.startsWith("8")) return `62${digits}`;
  return digits;
}

export function waUrl(message: string, phone?: string | null) {
  const to = normalizeWhatsapp(phone ?? OWNER_WHATSAPP);
  return `https://wa.me/${to}?text=${encodeURIComponent(message)}`;
}

const WIB_OFFSET = 7 * 3600_000;
const DAYS = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];

export function greeting(nowMs: number) {
  const hour = new Date(nowMs + WIB_OFFSET).getUTCHours();
  if (hour >= 4 && hour < 11) return "Selamat pagi";
  if (hour >= 11 && hour < 15) return "Selamat siang";
  if (hour >= 15 && hour < 18) return "Selamat sore";
  return "Selamat malam";
}

export function waDate(iso: string | null | undefined) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}/.test(iso)) return "";
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS[dow]}, ${d} ${MONTHS[m - 1]} ${y}`;
}

export function waDateTime(iso: string | null | undefined) {
  const date = waDate(iso);
  if (!date) return "";
  const time = iso!.length >= 16 ? iso!.slice(11, 16) : "";
  return time ? `${date} · ${time}` : date;
}

export function render(text: string, vars: WaVars) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  for (const line of lines) {
    const keys = placeholdersIn(line);
    if (keys.some((k) => !vars[k as WaPlaceholder]?.trim())) continue;
    out.push(line.replace(/\{([^{}\n]+)\}/g, (_, k: string) => vars[k as WaPlaceholder] ?? ""));
  }
  return out.join("\n").replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}

export function withSignature(text: string, audience: WaAudience) {
  if (audience !== "admin" || text.includes("Admin Shop and Bite")) return text;
  return `${text}${SIGN}`;
}

type SummaryLine = { restaurant: string; text: string };

function itemLines(order: Pick<Order, "items" | "queue">): SummaryLine[] {
  const out: SummaryLine[] = [];
  for (const i of order.items ?? []) {
    const mods = i.modifiers?.length ? ` (${i.modifiers.map((m) => m.optionName).join(", ")})` : "";
    const sh = shortageOf(i);
    const qty = sh ? fulfilledQtyOf(i) : i.qty;
    if (qty > 0) out.push({ restaurant: i.restaurantName, text: `• ${qty}x ${i.name}${mods}` });
    if (sh?.substitute) out.push({ restaurant: i.restaurantName, text: `• ${sh.substitute.qty}x ${sh.substitute.name} (pengganti ${i.name})` });
  }
  for (const p of order.queue?.preOrder ?? []) out.push({ restaurant: order.queue!.placeName, text: `• ${p.qty}x ${p.name}` });
  return out;
}

export function waSafeText(text: string) {
  return oneLine(text).replace(/([*_~`])/g, "$1\u200B");
}

function noteLines(order: Pick<Order, "items"> & Partial<Pick<Order, "restaurantNotes">>) {
  const out = new Map<string, string>();
  for (const i of order.items ?? []) {
    const note = order.restaurantNotes?.[i.restaurantId];
    if (note && !out.has(i.restaurantName)) out.set(i.restaurantName, `  📝 Catatan: ${waSafeText(note)}`);
  }
  return out;
}

export function itemSummary(order: Pick<Order, "items" | "queue"> & Partial<Pick<Order, "taxes" | "taxTotal" | "restaurantNotes">>, max = MAX_SUMMARY_ITEMS) {
  const lines = itemLines(order);
  const shown = lines.slice(0, max);
  const groups = new Map<string, string[]>();
  for (const l of shown) groups.set(l.restaurant, [...(groups.get(l.restaurant) ?? []), l.text]);
  for (const t of taxRowsFor({ items: order.items ?? [], taxes: order.taxes }, order.queue?.placeName)) {
    if (groups.has(t.restaurantName)) groups.get(t.restaurantName)!.push(`  ${t.label}: ${rupiah(t.taxAmount)}`);
  }
  for (const [r, line] of noteLines(order)) if (groups.has(r)) groups.get(r)!.push(line);
  const body = Array.from(groups, ([r, ls]) => (groups.size > 1 || r ? [`*${r}*`, ...ls].join("\n") : ls.join("\n"))).join("\n\n");
  const rest = lines.length - shown.length;
  return rest > 0 ? `${body}\n+${rest} item lainnya, cek di link pesanan` : body;
}

function shortageLines(order: Pick<Order, "items">) {
  const out: string[] = [];
  for (const i of order.items ?? []) {
    if (shortageOf(i)) out.push(`• ${i.name}: dapat ${fulfilledQtyOf(i)} dari ${i.qty} (${shortageHandling(i)})`);
    else if (i.stockOut?.action === "replace") out.push(`• ${i.stockOut.from.name} habis, diganti ${i.name}`);
    else if (i.stockOut?.action === "refund") out.push(`• ${i.name} habis, direfund ${rupiah(i.stockOut.amount)}`);
  }
  return out.join("\n");
}

export function refundAmount(order: Pick<Order, "items" | "refund">) {
  if (order.refund?.amount) return order.refund.amount;
  return stockRefundTotal(order) + cheaperRefundTotal(order);
}

export type WaContext = {
  settings?: Partial<PaymentSettings> | null;
  batches?: Pick<Batch, "id" | "number" | "name" | "shoppingDate" | "deadline">[];
  nowMs: number;
  origin?: string;
  extra?: WaVars;
};

export function waOrigin() {
  const env = siteUrl(process.env.NEXT_PUBLIC_SITE_URL);
  if (env !== "http://localhost:3000" || typeof window === "undefined") return env;
  return window.location.origin;
}

export function orderVars(order: Order, ctx: WaContext): WaVars {
  const type = orderTypeOf(order);
  const batch = ctx.batches?.find((b) => b.id === order.batchId);
  const origin = (ctx.origin ?? waOrigin()).replace(/\/+$/, "");
  const banks = ctx.settings?.bankAccounts ?? DEFAULT_BANK_ACCOUNTS;
  const q = order.queue;
  const charges = outstandingCharges(order).reduce((s, c) => s + c.amount, 0);
  const paid = order.paymentStatus === "paid";
  const refund = refundAmount(order);
  const scheduled = type === "batch" ? batch?.shoppingDate : type === "antri" ? q?.date : scheduledDateOf(order);
  const address = order.delivery === "courier" ? [order.address, order.city].filter(Boolean).join(", ") : ctx.settings?.waPickupInfo ?? "";
  const vars: WaVars = {
    sapaan: greeting(ctx.nowMs),
    nama: order.customerName,
    orderId: order.id,
    jenisOrder: type === "batch" && batch ? `Batch #${batch.number}` : ORDER_TYPE_LABEL[type],
    ringkasanItem: itemSummary(order),
    subtotal: rupiah(order.subtotal ?? 0),
    fee: order.jastipTotal ? rupiah(order.jastipTotal) : "",
    ppn: orderTaxTotal(order) ? rupiah(orderTaxTotal(order)) : "",
    biayaPrioritas: order.priorityFee ? rupiah(order.priorityFee) : order.queueFee ? rupiah(order.queueFee) : "",
    potongan: order.voucherDiscount ? rupiah(order.voucherDiscount) : "",
    total: rupiah(order.total ?? 0),
    metodeBayar: paymentMethodLabel(order.paymentMethod, banks.length ? banks : undefined),
    rekening: bankAccountLines(banks),
    batasBayar: type === "batch" && batch?.deadline ? waDateTime(batch.deadline) : "",
    tanggalBelanja: waDate(scheduled),
    jamAntar: type === "prioritas" && order.deliverBy ? order.deliverBy.slice(11, 16) : "",
    alamat: address,
    linkPesanan: `${origin}/account/orders/${encodeURIComponent(order.id)}`,
    alasan: order.proofRejection?.reason ?? order.cancelRequest?.note ?? order.confirmation?.note ?? order.cancelRequest?.reason ?? "",
    nominal: charges ? rupiah(charges) : refund ? rupiah(refund) : "",
    kurir: order.courierName ?? "",
    resi: order.courierTracking ?? "",
    linkLacak: order.trackingUrl ?? "",
    tempat: q?.placeName ?? "",
    namaAntrian: q?.queueName ?? "",
    jamDatang: q?.arrivalTime ?? "",
    jumlahOrang: q?.people ? String(q.people) : "",
    kekurangan: shortageLines(order),
    infoRefund: paid && refund ? `Refund sebesar ${rupiah(refund)} akan kami proses, mohon kirim nomor rekening dan nama pemilik rekening.` : "",
    menitMasukLagi: String(ctx.settings?.antri?.rejoinMinutes ?? DEFAULT_REJOIN_MINUTES),
  };
  return { ...vars, ...ctx.extra };
}

const NOMINAL_FROM: Partial<Record<WaTemplateId, (order: Order) => number>> = {
  "a-refund-processing": refundAmount,
  "a-refund-done": refundAmount,
  "a-cancel-approved": refundAmount,
  "a-extra-charge": (o) => outstandingCharges(o).reduce((s, c) => s + c.amount, 0),
  "c-extra-charge": (o) => outstandingCharges(o).reduce((s, c) => s + c.amount, 0),
};

const REASON_FROM: Partial<Record<WaTemplateId, (order: Order) => string | undefined>> = {
  "a-proof-rejected": (o) => o.proofRejection?.reason,
  "a-order-rejected": (o) => o.confirmation?.note,
  "a-cancel-rejected": (o) => o.cancelRequest?.note,
  "c-cancel-request": (o) => o.cancelRequest?.reason,
};

export function renderOrderMessage(id: WaTemplateId, order: Order, ctx: WaContext) {
  const vars = orderVars(order, ctx);
  const nominal = NOMINAL_FROM[id]?.(order);
  if (nominal !== undefined) vars.nominal = nominal ? rupiah(nominal) : "";
  const reason = REASON_FROM[id];
  if (reason) vars.alasan = reason(order) ?? "";
  Object.assign(vars, ctx.extra);
  return renderMessage(id, vars, ctx.settings);
}

export function renderMessage(id: WaTemplateId, vars: WaVars, settings?: TemplateSettings | null) {
  const d = templateDef(id);
  const text = templateText(id, settings);
  let message = withSignature(render(text, vars), d.audience);
  if (message.length > 3000 && vars.ringkasanItem) message = withSignature(render(text, { ...vars, ringkasanItem: vars.ringkasanItem.split("\n").slice(0, 4).join("\n") + "\n…cek di link pesanan" }), d.audience);
  return message;
}

export function sampleVars(nowMs: number, settings?: Partial<Pick<PaymentSettings, "bankAccounts">> | null): WaVars {
  const out: WaVars = {};
  for (const p of WA_PLACEHOLDERS) out[p.key] = p.sample;
  out.sapaan = greeting(nowMs);
  if (settings?.bankAccounts) out.rekening = bankAccountLines(settings.bankAccounts);
  return out;
}

type Rule = { relevant: (o: Order) => boolean; suggested?: (o: Order) => boolean };

const jastip = (o: Order) => orderTypeOf(o) !== "antri";
const flex = (o: Order) => orderTypeOf(o) !== "batch";
const antri = (o: Order) => orderTypeOf(o) === "antri";
const open = (o: Order) => o.status !== "cancelled";
const unpaid = (o: Order) => o.paymentStatus !== "paid" && o.paymentStatus !== "refunded";
const hasShortage = (o: Order) => (o.items ?? []).some((i) => shortageOf(i) || i.stockOut);
const pendingRefund = (o: Order) => o.refund?.status === "pending" || refundAmount(o) > 0;

export const ADMIN_RULES: Partial<Record<WaTemplateId, Rule>> = {
  "a-order-accepted": { relevant: (o) => flex(o) && open(o) && o.confirmation?.status === "accepted", suggested: (o) => unpaid(o) && !o.proofUploaded },
  "a-order-rejected": { relevant: (o) => flex(o) && o.confirmation?.status !== "accepted", suggested: (o) => o.confirmation?.status === "rejected" },
  "a-payment-reminder": { relevant: (o) => open(o) && unpaid(o) && (!flex(o) || o.confirmation?.status === "accepted"), suggested: (o) => !flex(o) && !o.proofUploaded },
  "a-payment-verified": { relevant: (o) => o.paymentStatus === "paid", suggested: (o) => o.status === "processing" },
  "a-proof-rejected": { relevant: (o) => !!o.proof || !!o.proofRejection, suggested: (o) => o.proofState === "rejected" || o.proofState === "needs_reupload" },
  "a-shopping-started": { relevant: (o) => jastip(o) && open(o) && o.paymentStatus === "paid", suggested: (o) => o.status === "shopping" && !hasShortage(o) },
  "a-stock-ask": { relevant: (o) => jastip(o) && (o.status === "shopping" || o.status === "processing" || hasShortage(o)), suggested: () => false },
  "a-shortage": { relevant: hasShortage, suggested: (o) => o.status === "shopping" || o.status === "ready-to-ship" },
  "a-extra-charge": { relevant: (o) => outstandingCharges(o).length > 0, suggested: () => true },
  "a-refund-processing": { relevant: pendingRefund, suggested: (o) => o.refund?.status === "pending" },
  "a-refund-done": { relevant: (o) => o.refund?.status === "refunded" || refundAmount(o) > 0, suggested: (o) => o.refund?.status === "refunded" },
  "a-ready-to-ship": { relevant: (o) => jastip(o) && o.delivery === "courier" && ["ready-to-ship", "shipping"].includes(o.status), suggested: (o) => o.status === "ready-to-ship" },
  "a-shipped": { relevant: (o) => jastip(o) && o.delivery === "courier" && ["ready-to-ship", "shipping", "completed"].includes(o.status), suggested: (o) => o.status === "shipping" },
  "a-ready-pickup": { relevant: (o) => jastip(o) && o.delivery === "pickup" && ["ready-to-ship", "shipping", "completed"].includes(o.status), suggested: (o) => o.status === "ready-to-ship" },
  "a-completed-review": { relevant: (o) => o.status === "completed", suggested: () => true },
  "a-cancel-approved": { relevant: (o) => !!o.cancelRequest || o.status === "cancelled", suggested: (o) => o.cancelRequest?.status === "approved" },
  "a-cancel-rejected": { relevant: (o) => !!o.cancelRequest, suggested: (o) => o.cancelRequest?.status === "rejected" },
  "a-antri-scheduled": { relevant: (o) => antri(o) && open(o) && o.paymentStatus === "paid", suggested: (o) => o.queue?.status === "scheduled" },
  "a-antri-reminder": { relevant: (o) => antri(o) && (o.queue?.status === "queueing" || o.queue?.status === "scheduled"), suggested: (o) => o.queue?.status === "queueing" },
  "a-antri-called": { relevant: (o) => antri(o) && (o.queue?.status === "queueing" || o.queue?.status === "called"), suggested: (o) => o.queue?.status === "called" },
  "a-antri-forfeited": { relevant: (o) => antri(o) && o.queue?.status === "forfeited", suggested: (o) => !o.queue?.rejoinRequest },
  "a-antri-rejoin-approved": { relevant: (o) => antri(o) && o.queue?.rejoinRequest?.status === "approved", suggested: (o) => o.queue?.status === "queueing" },
};

export function adminTemplatesFor(order: Order) {
  const list = WA_TEMPLATES.filter((t) => t.audience === "admin").map((t) => {
    const rule = ADMIN_RULES[t.id];
    return { id: t.id as WaTemplateId, label: t.label, relevant: !!rule?.relevant(order), suggested: !!rule?.relevant(order) && !!rule?.suggested?.(order) };
  });
  const relevant = list.filter((t) => t.relevant);
  return [...relevant.filter((t) => t.suggested), ...relevant.filter((t) => !t.suggested)];
}

export function customerTemplateFor(order: Order): WaTemplateId {
  if (antri(order)) return order.queue?.status === "forfeited" ? "c-rejoin" : "c-antri";
  if (flex(order)) return "c-ask-flex";
  return "c-ask-order";
}

export type WaFollowUp = { templateId: WaTemplateId; orderIds: string[] };

export function followUpForUpdate(order: Pick<Order, "delivery" | "orderType">, patch: { status?: string; paymentStatus?: string }): WaTemplateId | null {
  const antriOrder = orderTypeOf(order) === "antri";
  if (patch.paymentStatus === "paid") return antriOrder ? "a-antri-scheduled" : "a-payment-verified";
  if (antriOrder) return patch.status === "cancelled" ? "a-cancel-approved" : null;
  if (patch.status === "shipping") return order.delivery === "courier" ? "a-shipped" : "a-ready-pickup";
  if (patch.status === "ready-to-ship") return order.delivery === "pickup" ? "a-ready-pickup" : "a-ready-to-ship";
  if (patch.status === "shopping") return "a-shopping-started";
  if (patch.status === "completed") return "a-completed-review";
  if (patch.status === "cancelled") return "a-cancel-approved";
  return null;
}

export function followUpForAction(action: { action: string; queueStatus?: string; approve?: boolean }): WaTemplateId | null {
  switch (action.action) {
    case "accept-dadakan":
      return "a-order-accepted";
    case "reject-dadakan":
      return "a-order-rejected";
    case "approve-cancel":
      return "a-cancel-approved";
    case "reject-cancel":
      return "a-cancel-rejected";
    case "mark-refunded":
    case "mark-item-refunded":
      return "a-refund-done";
    case "refund-item":
    case "replace-item":
      return "a-shortage";
    case "queue-status":
      if (action.queueStatus === "forfeited") return "a-antri-forfeited";
      if (action.queueStatus === "called") return "a-antri-called";
      if (action.queueStatus === "queueing") return "a-antri-reminder";
      return null;
    case "rejoin-decision":
      return action.approve ? "a-antri-rejoin-approved" : null;
    default:
      return null;
  }
}

export function followUpForProof(kind: "approve" | "reject"): WaTemplateId {
  return kind === "approve" ? "a-payment-verified" : "a-proof-rejected";
}

export const WA_LOG_LIMIT = 50;
export const WA_LOG_DOC = "wa";

export type WaLog = { templateId: WaTemplateId; label: string; at: string; by: string };

export function appendWaLog(logs: unknown, entry: WaLog): WaLog[] {
  const list = Array.isArray(logs) ? (logs as WaLog[]).filter((l) => l && typeof l.at === "string") : [];
  return [...list, entry].slice(-WA_LOG_LIMIT);
}

export function batchVars(batch: Pick<Batch, "number" | "name" | "shoppingDate" | "deadline">, origin?: string): WaVars {
  return {
    namaBatch: `Batch #${batch.number} · ${batch.name}`,
    tanggalBelanja: waDate(batch.shoppingDate),
    batasBayar: waDateTime(batch.deadline),
    linkToko: (origin ?? waOrigin()).replace(/\/+$/, ""),
  };
}

export function lastWaLog(logs: WaLog[] | null | undefined) {
  return logs?.length ? logs[logs.length - 1] : null;
}

export const QUEUE_NOTIFY_TEMPLATE: Partial<Record<WaTemplateId, "reminder" | "called">> = { "a-antri-reminder": "reminder", "a-antri-called": "called" };
