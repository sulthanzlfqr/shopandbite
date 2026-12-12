export const MAX_RESTAURANT_NOTE = 200;
export const MAX_NOTE_RESTAURANTS = 50;
export const RESTAURANT_NOTE_PLACEHOLDER = "Gula sedikit, tolong pilihin yang masih anget";
export const CART_NOTES_KEY = "shopandbite-cart-notes-v1";

export type RestaurantNotes = Record<string, string>;

const NOTE_ID = /^[A-Za-z0-9_-]{1,120}$/;

export function restaurantNoteLabel(name: string) {
  return `Catatan untuk ${name}`;
}

export function cleanNote(raw: unknown) {
  if (typeof raw !== "string") return "";
  return raw.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
}

export function clampNote(raw: string) {
  return Array.from(raw.replace(/\r\n?/g, "\n")).slice(0, MAX_RESTAURANT_NOTE).join("");
}

export function noteLength(raw: string) {
  return Array.from(raw).length;
}

export function sanitizeNotes(raw: unknown): RestaurantNotes {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: RestaurantNotes = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>).slice(0, MAX_NOTE_RESTAURANTS)) {
    if (!NOTE_ID.test(id) || typeof value !== "string") continue;
    const note = clampNote(value);
    if (note.trim()) out[id] = note;
  }
  return out;
}

export function readStoredNotes(raw: string | null | undefined): RestaurantNotes {
  if (!raw) return {};
  try {
    return sanitizeNotes(JSON.parse(raw));
  } catch {
    return {};
  }
}

export function withNote(notes: RestaurantNotes, restaurantId: string, text: string): RestaurantNotes {
  const note = clampNote(text);
  const next = { ...notes };
  if (note.trim()) next[restaurantId] = note;
  else delete next[restaurantId];
  return next;
}

export function parseRestaurantNotes(raw: unknown): { notes: RestaurantNotes } | { error: string } {
  if (raw === undefined || raw === null) return { notes: {} };
  if (typeof raw !== "object" || Array.isArray(raw)) return { error: "Catatan per resto gak valid." };
  const entries = Object.entries(raw as Record<string, unknown>);
  if (entries.length > MAX_NOTE_RESTAURANTS) return { error: "Catatan per resto gak valid." };
  const notes: RestaurantNotes = {};
  for (const [id, value] of entries) {
    if (!NOTE_ID.test(id)) return { error: "Catatan per resto gak valid." };
    if (typeof value !== "string") return { error: "Catatan per resto harus berupa teks." };
    const note = cleanNote(value);
    if (noteLength(note) > MAX_RESTAURANT_NOTE) return { error: `Catatan per resto maksimal ${MAX_RESTAURANT_NOTE} karakter.` };
    if (note) notes[id] = note;
  }
  return { notes };
}

export function notesForOrder(notes: RestaurantNotes, restaurantIds: string[]): RestaurantNotes {
  const out: RestaurantNotes = {};
  for (const id of restaurantIds) if (notes[id]) out[id] = notes[id];
  return out;
}

export function orderNotesFromDoc(raw: unknown): RestaurantNotes | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const out: RestaurantNotes = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    const note = cleanNote(value);
    if (note) out[id] = note;
  }
  return Object.keys(out).length ? out : undefined;
}

export function restaurantNote(order: { restaurantNotes?: RestaurantNotes }, restaurantId: string) {
  return order.restaurantNotes?.[restaurantId] ?? "";
}

export function orderRestaurantNotes(order: { items: { restaurantId: string; restaurantName: string }[]; restaurantNotes?: RestaurantNotes }) {
  const out: { restaurantId: string; restaurant: string; note: string }[] = [];
  for (const i of order.items ?? []) {
    const note = order.restaurantNotes?.[i.restaurantId];
    if (note && !out.some((x) => x.restaurantId === i.restaurantId)) out.push({ restaurantId: i.restaurantId, restaurant: i.restaurantName, note });
  }
  return out;
}

export function oneLine(note: string) {
  return note.replace(/\s+/g, " ").trim();
}
