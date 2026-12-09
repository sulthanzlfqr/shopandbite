import { batchDeadlinePassed, batchIsOpen } from "./batch-availability";
import { formatDay } from "./format";
import type { Batch } from "./types";

type StatusBatch = Pick<Batch, "id" | "number" | "name" | "status" | "deadline" | "shoppingDate">;

export type BatchState<B extends StatusBatch = Batch> =
  | { kind: "open"; batch: B; deadlinePassed: boolean }
  | { kind: "next"; batch: B }
  | { kind: "none" };

export const NO_BATCH_TEXT = "Belum ada batch yang buka.";
export const NO_BATCH_DADAKAN_TEXT = "Belum ada batch yang buka. Kamu tetap bisa order dadakan.";
export const STILL_OPEN_TEXT = "masih bisa ikut";

export function batchTitle(batch: Pick<Batch, "number" | "name">) {
  return `Batch #${batch.number} · ${batch.name}`;
}

export function deadlineLabel(deadline: string) {
  const time = deadline.length > 10 ? deadline.slice(11, 16) : "";
  return time ? `${formatDay(deadline)} ${time} WIB` : formatDay(deadline);
}

export function batchState<B extends StatusBatch>(batches: B[], nowIso: string | null | undefined): BatchState<B> {
  const open = batches.find((b) => batchIsOpen(b));
  if (open) return { kind: "open", batch: open, deadlinePassed: batchDeadlinePassed(open, nowIso) };
  const today = nowIso ? nowIso.slice(0, 10) : null;
  const next = batches
    .filter((b) => b.status === "closed" && typeof b.shoppingDate === "string" && (!today || b.shoppingDate >= today))
    .sort((a, b) => a.shoppingDate.localeCompare(b.shoppingDate))[0];
  return next ? { kind: "next", batch: next } : { kind: "none" };
}

export function joinBatchText(batch: Pick<Batch, "name" | "shoppingDate">) {
  return `Ikut ${batch.name} · belanja ${formatDay(batch.shoppingDate)}`;
}

export function openDeadlineText(batch: Pick<Batch, "deadline">, deadlinePassed: boolean) {
  return deadlinePassed ? STILL_OPEN_TEXT : `order sebelum ${deadlineLabel(batch.deadline)}`;
}

export function batchStateText(state: BatchState<StatusBatch>, options: { acceptDadakan: boolean }) {
  if (state.kind === "open") return `${batchTitle(state.batch)} lagi buka · belanja ${formatDay(state.batch.shoppingDate)} · ${openDeadlineText(state.batch, state.deadlinePassed)}`;
  if (state.kind === "next") return `Batch berikutnya: ${batchTitle(state.batch)} · ${formatDay(state.batch.shoppingDate)}`;
  return options.acceptDadakan ? NO_BATCH_DADAKAN_TEXT : NO_BATCH_TEXT;
}

export function restaurantBatchLabel(state: BatchState<StatusBatch>) {
  return state.kind === "none" ? "Belum ada batch" : "Batch berikutnya";
}
