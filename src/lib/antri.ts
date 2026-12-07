import { formatDay, normalizePhone, rupiah } from "./format";
import { chooseModifiers, validateModifierGroups } from "./modifiers";
import { parseOpeningHours, validateOpeningHours } from "./opening-hours";
import { normalizeInstagram } from "./restaurant-info";
import type { AntriPrices, AntriSettings, ModifierGroup, Order, OrderQueue, QueueCustomPlace, QueueMenuItem, QueuePlace, QueuePreOrderLine, QueueStatus } from "./types";

export const DEFAULT_ANTRI_PRICES: AntriPrices = { weekdaySmall: 55000, weekdayLarge: 65000, weekendSmall: 65000, weekendLarge: 75000 };
export const DEFAULT_ANTRI_SETTINGS: AntriSettings = { acceptAntri: true, confirmHours: 3, largeFrom: 6, prices: DEFAULT_ANTRI_PRICES, holidays: [] };
export const ANTRI_LIMITS = {
  confirmHours: { min: 1, max: 72 },
  largeFrom: { min: 2, max: 50 },
  price: { min: 0, max: 5_000_000 },
} as const;
export const MAX_HOLIDAYS = 200;
export const DEFAULT_MAX_PEOPLE = 20;
export const MAX_PREORDER_LINES = 30;
export const ANTRI_MAX_DAYS_AHEAD = 30;

export const ANTRI_TERMS_VERSION = "2026-12-06-antri";

export function antriTerms(prices: AntriPrices = DEFAULT_ANTRI_PRICES, largeFrom = 6) {
  return [
    "Kami mengantrikan namamu untuk dine in di resto pilihan. Harga sudah termasuk jasa antri, belum termasuk makanan yang kamu pesan di tempat.",
    `Harga: weekday ${rupiah(prices.weekdaySmall)} (sampai ${largeFrom - 1} orang) / ${rupiah(prices.weekdayLarge)} (${largeFrom} orang ke atas). Weekend & tanggal merah ${rupiah(prices.weekendSmall)} / ${rupiah(prices.weekendLarge)}.`,
    "Pre-order makanan (kalau ada) dibayar di muka bersama biaya antri, nanti kami pesankan dan bayarkan.",
    "Admin konfirmasi dulu ketersediaannya, kamu bayar setelah dikonfirmasi.",
    "Kalau kami sudah mulai antri, pesanan gak bisa dibatalkan dan gak bisa direfund.",
    "Kalau kamu gak jadi datang, terlambat, atau antrian sudah dipanggil tapi kamu belum ada, antrian hangus dan gak bisa direfund.",
  ];
}

export const ANTRI_TERMS_REQUIRED = "Kamu perlu baca dan setuju ketentuan jasa antri dulu ya.";
export const ANTRI_CLOSED_MESSAGE = "Jasa antri lagi gak dibuka.";
export const ANTRI_LOCKED_MESSAGE = "Kami udah mulai antri, jadi pesanan ini gak bisa dibatalkan atau direfund.";

export const QUEUE_STATUS_LABEL: Record<QueueStatus, string> = {
  scheduled: "Terjadwal",
  queueing: "Lagi diantriin",
  called: "Giliran dipanggil",
  done: "Selesai",
  forfeited: "Hangus",
};

export const QUEUE_FLOW: Record<QueueStatus, QueueStatus[]> = {
  scheduled: ["queueing", "forfeited"],
  queueing: ["called", "done", "forfeited"],
  called: ["done", "forfeited"],
  done: [],
  forfeited: [],
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function validDate(value: unknown): value is string {
  if (typeof value !== "string" || !DATE.test(value)) return false;
  const d = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
}

function intIn(value: unknown, limit: { min: number; max: number }, fallback: number) {
  return typeof value === "number" && Number.isInteger(value) && value >= limit.min && value <= limit.max ? value : fallback;
}

function cleanHolidays(raw: unknown) {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.filter(validDate))).sort().slice(0, MAX_HOLIDAYS);
}

export function parseAntriSettings(raw: unknown): AntriSettings {
  const data = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const d = DEFAULT_ANTRI_SETTINGS;
  const p = data.antriPrices && typeof data.antriPrices === "object" ? (data.antriPrices as Record<string, unknown>) : {};
  return {
    acceptAntri: typeof data.acceptAntri === "boolean" ? data.acceptAntri : d.acceptAntri,
    confirmHours: intIn(data.antriConfirmHours, ANTRI_LIMITS.confirmHours, d.confirmHours),
    largeFrom: intIn(data.antriLargeFrom, ANTRI_LIMITS.largeFrom, d.largeFrom),
    prices: {
      weekdaySmall: intIn(p.weekdaySmall, ANTRI_LIMITS.price, d.prices.weekdaySmall),
      weekdayLarge: intIn(p.weekdayLarge, ANTRI_LIMITS.price, d.prices.weekdayLarge),
      weekendSmall: intIn(p.weekendSmall, ANTRI_LIMITS.price, d.prices.weekendSmall),
      weekendLarge: intIn(p.weekendLarge, ANTRI_LIMITS.price, d.prices.weekendLarge),
    },
    holidays: cleanHolidays(data.holidays),
  };
}

const PRICE_LABEL: Record<keyof AntriPrices, string> = {
  weekdaySmall: "Harga weekday rombongan kecil",
  weekdayLarge: "Harga weekday rombongan besar",
  weekendSmall: "Harga weekend rombongan kecil",
  weekendLarge: "Harga weekend rombongan besar",
};

export function validateAntriSettings(raw: unknown): Record<string, unknown> | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Pengaturan jasa antri gak valid." };
  const body = raw as Record<string, unknown>;
  const patch: Record<string, unknown> = {};
  if (body.acceptAntri !== undefined) {
    if (typeof body.acceptAntri !== "boolean") return { error: "Pengaturan jasa antri gak valid." };
    patch.acceptAntri = body.acceptAntri;
  }
  const ints = [
    ["confirmHours", "antriConfirmHours", "Batas konfirmasi", ANTRI_LIMITS.confirmHours],
    ["largeFrom", "antriLargeFrom", "Batas rombongan besar", ANTRI_LIMITS.largeFrom],
  ] as const;
  for (const [key, stored, label, limit] of ints) {
    const v = body[key];
    if (v === undefined) continue;
    if (typeof v !== "number" || !Number.isInteger(v) || v < limit.min || v > limit.max) return { error: `${label} harus angka bulat ${limit.min}–${limit.max}.` };
    patch[stored] = v;
  }
  if (body.prices !== undefined) {
    if (!body.prices || typeof body.prices !== "object") return { error: "Harga jasa antri gak valid." };
    const p = body.prices as Record<string, unknown>;
    const prices: Record<string, number> = {};
    for (const key of Object.keys(PRICE_LABEL) as (keyof AntriPrices)[]) {
      const v = p[key];
      if (typeof v !== "number" || !Number.isInteger(v) || v < ANTRI_LIMITS.price.min || v > ANTRI_LIMITS.price.max) return { error: `${PRICE_LABEL[key]} gak valid.` };
      prices[key] = v;
    }
    patch.antriPrices = prices;
  }
  if (body.holidays !== undefined) {
    if (!Array.isArray(body.holidays)) return { error: "Daftar tanggal merah gak valid." };
    if (body.holidays.length > MAX_HOLIDAYS) return { error: `Maksimal ${MAX_HOLIDAYS} tanggal merah.` };
    const bad = body.holidays.find((h) => !validDate(h));
    if (bad !== undefined) return { error: `Tanggal merah ${String(bad)} gak valid. Pakai format YYYY-MM-DD.` };
    patch.holidays = cleanHolidays(body.holidays);
  }
  return patch;
}

export function isWeekendDate(date: string, holidays: string[]) {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  return dow === 0 || dow === 6 || holidays.includes(date);
}

export function queuePrice(settings: Pick<AntriSettings, "prices" | "largeFrom" | "holidays">, date: string, people: number) {
  const weekend = isWeekendDate(date, settings.holidays);
  const large = people >= settings.largeFrom;
  const p = settings.prices;
  const fee = weekend ? (large ? p.weekendLarge : p.weekendSmall) : large ? p.weekdayLarge : p.weekdaySmall;
  return { fee, weekend, large };
}

export function antriOrderId(date: string, code: string) {
  return `SNB-2${date.slice(5, 7)}${date.slice(8, 10)}-${code}`;
}

export function antriDateRange(todayIso: string) {
  const today = todayIso.slice(0, 10);
  const max = new Date(Date.parse(`${today}T00:00:00Z`) + ANTRI_MAX_DAYS_AHEAD * 86400000).toISOString().slice(0, 10);
  return { min: today, max };
}

export function placeMenu(place: Pick<QueuePlace, "useRestaurantMenu" | "menu" | "restaurantId">, products: { id: string; restaurantId: string; name: string; price: number; isAvailable?: boolean; modifiers?: ModifierGroup[] }[]): QueueMenuItem[] {
  if (place.useRestaurantMenu && place.restaurantId) {
    return products
      .filter((p) => p.restaurantId === place.restaurantId && p.isAvailable !== false)
      .map((p) => ({ id: p.id, name: p.name, price: p.price, ...(p.modifiers?.length ? { modifiers: p.modifiers } : {}) }));
  }
  return place.menu;
}

export function pricePreOrder(menu: QueueMenuItem[], raw: unknown): { lines: QueuePreOrderLine[]; total: number } | { error: string } {
  if (raw === undefined || raw === null) return { lines: [], total: 0 };
  if (!Array.isArray(raw)) return { error: "Pre-order gak valid." };
  if (raw.length > MAX_PREORDER_LINES) return { error: `Maksimal ${MAX_PREORDER_LINES} baris pre-order.` };
  const lines: QueuePreOrderLine[] = [];
  for (const item of raw) {
    const r = item && typeof item === "object" ? (item as Record<string, unknown>) : {};
    const menuItem = menu.find((m) => m.id === r.itemId);
    if (!menuItem) return { error: "Ada menu pre-order yang udah gak tersedia." };
    const qty = r.qty;
    if (typeof qty !== "number" || !Number.isInteger(qty) || qty < 1 || qty > 50) return { error: `Jumlah ${menuItem.name} gak valid.` };
    const mods = chooseModifiers(menuItem.modifiers, r.modifiers);
    if ("error" in mods) return { error: `${menuItem.name}: ${mods.error}` };
    const unitPrice = menuItem.price + mods.extra;
    lines.push({ itemId: menuItem.id, name: menuItem.name, qty, basePrice: menuItem.price, modifiers: mods.chosen, unitPrice, lineTotal: unitPrice * qty });
  }
  return { lines, total: lines.reduce((s, l) => s + l.lineTotal, 0) };
}

export const CUSTOM_PLACE_ID = "custom";
export const CUSTOM_PLACE_BADGE = "Resto custom";

export function parseCustomPlace(raw: unknown): QueueCustomPlace | { error: string } {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const name = typeof b.name === "string" ? b.name.trim().replace(/\s+/g, " ") : "";
  if (name.length < 2 || name.length > 80) return { error: "Nama resto 2–80 karakter." };
  const instagram = normalizeInstagram(b.instagram);
  if (typeof instagram !== "string") return { error: instagram.error };
  return { name, instagram: instagram || null };
}

export function customQueuePlace(custom: QueueCustomPlace): QueuePlace {
  return { id: CUSTOM_PLACE_ID, name: custom.name, restaurantId: null, instagram: custom.instagram, active: true, maxPeople: DEFAULT_MAX_PEOPLE, preOrder: { enabled: false, required: false }, useRestaurantMenu: false, menu: [] };
}

export type QueueOrderInput = {
  placeId: string;
  customPlace?: QueueCustomPlace;
  queueName: string;
  whatsapp: string;
  date: string;
  arrivalTime: string;
  people: number;
  notes?: string;
  preOrder: unknown;
  termsVersion: string;
};

export function parseQueueInput(raw: unknown): QueueOrderInput | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Data jasa antri gak valid." };
  const b = raw as Record<string, unknown>;
  if (b.antriTermsAccepted !== true || b.antriTermsVersion !== ANTRI_TERMS_VERSION) return { error: ANTRI_TERMS_REQUIRED };
  if (typeof b.placeId !== "string" || !/^[A-Za-z0-9_-]{1,80}$/.test(b.placeId)) return { error: "Pilih tempat antri dulu ya." };
  const customPlace = b.placeId === CUSTOM_PLACE_ID ? parseCustomPlace(b.customPlace) : undefined;
  if (customPlace && "error" in customPlace) return customPlace;
  const queueName = typeof b.queueName === "string" ? b.queueName.trim() : "";
  if (queueName.length < 2 || queueName.length > 60) return { error: "Nama antrian 2–60 karakter." };
  const whatsapp = typeof b.whatsapp === "string" ? normalizePhone(b.whatsapp) : "";
  if (!/^628\d{8,12}$/.test(whatsapp)) return { error: "Nomor WhatsApp belum valid." };
  if (!validDate(b.date)) return { error: "Pilih tanggal antri." };
  if (typeof b.arrivalTime !== "string" || !TIME.test(b.arrivalTime)) return { error: "Pilih jam kamu datang." };
  if (typeof b.people !== "number" || !Number.isInteger(b.people) || b.people < 1 || b.people > 100) return { error: "Jumlah orang gak valid." };
  const notes = typeof b.notes === "string" ? b.notes.trim() : "";
  if (notes.length > 300) return { error: "Catatan maksimal 300 karakter." };
  return { placeId: b.placeId, ...(customPlace ? { customPlace } : {}), queueName, whatsapp, date: b.date, arrivalTime: b.arrivalTime, people: b.people, notes: notes || undefined, preOrder: b.preOrder, termsVersion: ANTRI_TERMS_VERSION };
}

export function queueBookingError(place: Pick<QueuePlace, "active" | "maxPeople" | "preOrder" | "name">, input: Pick<QueueOrderInput, "date" | "people" | "arrivalTime">, preOrderLines: number, nowIso: string): string | null {
  if (!place.active) return `${place.name} lagi gak nerima jasa antri.`;
  if (input.people > place.maxPeople) return `Maksimal ${place.maxPeople} orang buat ${place.name}.`;
  const { min, max } = antriDateRange(nowIso);
  if (input.date < min || input.date > max) return `Tanggal antri bisa dipilih dari ${formatDay(min)} sampai ${formatDay(max)}.`;
  if (input.date === min && input.arrivalTime <= nowIso.slice(11, 16)) return "Jam datang udah lewat. Pilih jam lain ya.";
  if (place.preOrder.enabled && place.preOrder.required && preOrderLines === 0) return "Tempat ini wajib pre-order makanan.";
  if (!place.preOrder.enabled && preOrderLines > 0) return "Tempat ini gak nerima pre-order.";
  return null;
}

export function newQueue(input: QueueOrderInput, place: Pick<QueuePlace, "id" | "name" | "restaurantId">, weekend: boolean, preOrder: { lines: QueuePreOrderLine[]; total: number }): OrderQueue {
  return {
    placeId: place.id,
    placeName: input.customPlace?.name ?? place.name,
    ...(input.customPlace ? { customPlace: input.customPlace } : {}),
    restaurantId: input.customPlace ? null : place.restaurantId ?? null,
    queueName: input.queueName,
    whatsapp: input.whatsapp,
    date: input.date,
    arrivalTime: input.arrivalTime,
    people: input.people,
    ...(input.notes ? { notes: input.notes } : {}),
    status: "scheduled",
    weekend,
    preOrder: preOrder.lines,
    preOrderTotal: preOrder.total,
    termsVersion: input.termsVersion,
  };
}

type QueueOrder = Pick<Order, "status" | "paymentStatus"> & Partial<Pick<Order, "orderType" | "queue" | "confirmation">>;

export function queueStarted(order: Partial<Pick<Order, "orderType" | "queue">>) {
  return order.orderType === "antri" && !!order.queue && order.queue.status !== "scheduled";
}

export function queueStatusUpdate(order: QueueOrder | undefined, next: unknown, input: { by: string; now: string }): { patch: Record<string, unknown> } | { status: number; error: string } {
  if (!order || order.orderType !== "antri" || !order.queue) return { status: 404, error: "Pesanan jasa antri gak ketemu." };
  if (order.status === "cancelled") return { status: 409, error: "Pesanan ini udah dibatalkan." };
  if (typeof next !== "string" || !(next in QUEUE_STATUS_LABEL)) return { status: 400, error: "Status antri gak valid." };
  const to = next as QueueStatus;
  const from = order.queue.status;
  if (!QUEUE_FLOW[from].includes(to)) return { status: 409, error: `Status gak bisa pindah dari ${QUEUE_STATUS_LABEL[from]} ke ${QUEUE_STATUS_LABEL[to]}.` };
  if (to !== "forfeited" && order.paymentStatus !== "paid") return { status: 409, error: "Pembayaran belum lunas, belum bisa mulai antri." };
  const finished = to === "done" || to === "forfeited";
  return {
    patch: {
      queue: { ...order.queue, status: to, statusAt: input.now, statusBy: input.by },
      ...(finished ? { status: "completed" } : order.status !== "processing" && order.paymentStatus === "paid" ? { status: "processing" } : {}),
    },
  };
}

export function validateQueuePlace(raw: unknown, restaurants: { id: string; name: string; address?: string; instagram?: string | null; openingHours?: unknown }[]): Omit<QueuePlace, "id"> | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Data tempat antri gak valid." };
  const b = raw as Record<string, unknown>;
  const restaurantId = typeof b.restaurantId === "string" && b.restaurantId ? b.restaurantId : null;
  const linked = restaurantId ? restaurants.find((r) => r.id === restaurantId) : undefined;
  if (restaurantId && !linked) return { error: "Resto yang dipilih gak ketemu." };
  const name = linked ? linked.name : typeof b.name === "string" ? b.name.trim() : "";
  if (name.length < 2 || name.length > 80) return { error: "Nama tempat 2–80 karakter." };
  const address = linked ? linked.address ?? "" : typeof b.address === "string" ? b.address.trim() : "";
  if (address.length > 200) return { error: "Alamat maksimal 200 karakter." };
  let instagram: string | null = null;
  if (linked) instagram = linked.instagram ?? null;
  else if (typeof b.instagram === "string" && b.instagram.trim()) {
    const ig = normalizeInstagram(b.instagram);
    if (typeof ig !== "string") return ig;
    instagram = ig || null;
  }
  let openingHours = linked ? parseOpeningHours(linked.openingHours) : null;
  if (!linked && b.openingHours) {
    const parsed = validateOpeningHours(b.openingHours);
    if ("error" in parsed) return parsed;
    openingHours = parsed;
  }
  const customerNote = typeof b.customerNote === "string" ? b.customerNote.trim() : "";
  if (customerNote.length > 500) return { error: "Catatan buat customer maksimal 500 karakter." };
  const maxPeople = b.maxPeople === undefined ? DEFAULT_MAX_PEOPLE : b.maxPeople;
  if (typeof maxPeople !== "number" || !Number.isInteger(maxPeople) || maxPeople < 1 || maxPeople > 100) return { error: "Maksimal orang harus 1–100." };
  const pre = b.preOrder && typeof b.preOrder === "object" ? (b.preOrder as Record<string, unknown>) : {};
  const preOrder = { enabled: pre.enabled === true, required: pre.enabled === true && pre.required === true };
  const useRestaurantMenu = !!linked && b.useRestaurantMenu === true;
  const menu: QueueMenuItem[] = [];
  if (!useRestaurantMenu && Array.isArray(b.menu)) {
    if (b.menu.length > 100) return { error: "Maksimal 100 menu pre-order." };
    for (const m of b.menu) {
      const item = m && typeof m === "object" ? (m as Record<string, unknown>) : {};
      const itemName = typeof item.name === "string" ? item.name.trim() : "";
      if (itemName.length < 2 || itemName.length > 80) return { error: "Nama menu pre-order 2–80 karakter." };
      if (typeof item.price !== "number" || !Number.isInteger(item.price) || item.price < 0 || item.price > 5_000_000) return { error: `Harga ${itemName} gak valid.` };
      const id = typeof item.id === "string" && /^[a-z0-9-]{1,60}$/.test(item.id) ? item.id : `m${menu.length + 1}`;
      if (menu.some((x) => x.id === id)) return { error: `Menu ${itemName} dobel.` };
      const modifiers = validateModifierGroups(item.modifiers);
      if ("error" in modifiers) return { error: `${itemName}: ${modifiers.error}` };
      menu.push({ id, name: itemName, price: item.price, ...(modifiers.length ? { modifiers } : {}) });
    }
  }
  if (preOrder.enabled && !useRestaurantMenu && menu.length === 0) return { error: "Tambahin minimal satu menu pre-order, atau pakai menu resto." };
  return { name, restaurantId, address, instagram, openingHours, active: b.active !== false, customerNote, maxPeople, preOrder, useRestaurantMenu, menu };
}
