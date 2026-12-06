import type { BatchStatus } from "./types";

export const BATCH_STATUSES: BatchStatus[] = ["open", "closed", "completed"];
const DOC_ID = /^[A-Za-z0-9_-]{1,100}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const DATETIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

export type BatchInput = {
  id: string | null;
  data: { number: number; name: string; shoppingDate: string; deadline: string; status: BatchStatus; capacity: number; restaurantIds: string[] };
};

export function isDocId(value: unknown): value is string {
  return typeof value === "string" && DOC_ID.test(value);
}

export function parseBatchInput(raw: unknown): BatchInput | { error: string } {
  const b = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const id = b.id === undefined || b.id === null || b.id === "" ? null : b.id;
  if (id !== null && !isDocId(id)) return { error: "ID batch gak valid." };
  const number = b.number;
  if (typeof number !== "number" || !Number.isInteger(number) || number < 1 || number > 99999) return { error: "Nomor batch harus angka bulat positif." };
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (name.length < 3 || name.length > 60) return { error: "Nama batch 3–60 karakter." };
  if (typeof b.shoppingDate !== "string" || !DATE.test(b.shoppingDate)) return { error: "Tanggal belanja wajib diisi." };
  if (typeof b.deadline !== "string" || !DATETIME.test(b.deadline)) return { error: "Deadline wajib diisi." };
  if (b.deadline.slice(0, 10) > b.shoppingDate) return { error: "Deadline harus sebelum hari belanja." };
  if (typeof b.status !== "string" || !(BATCH_STATUSES as string[]).includes(b.status)) return { error: "Status batch gak valid." };
  const capacity = b.capacity;
  if (typeof capacity !== "number" || !Number.isInteger(capacity) || capacity < 1 || capacity > 100000) return { error: "Kapasitas minimal 1." };
  if (!Array.isArray(b.restaurantIds) || b.restaurantIds.length > 500 || !b.restaurantIds.every(isDocId)) return { error: "Daftar resto gak valid." };
  const restaurantIds = Array.from(new Set(b.restaurantIds));
  if (!restaurantIds.length) return { error: "Pilih minimal satu resto yang ikut batch ini." };
  return { id, data: { number, name, shoppingDate: b.shoppingDate, deadline: b.deadline, status: b.status as BatchStatus, capacity, restaurantIds } };
}
