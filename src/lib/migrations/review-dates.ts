import { localIsoFromString, toLocalIso } from "../data/convert";

export type ReviewRow = { id: string; data: Record<string, unknown> };
export type ReviewDatePatch = { id: string; replyAt: string; from: string };
export type ReviewDatePlan = { checked: number; replies: number; patches: ReviewDatePatch[]; reports: string[] };

function localOf(value: unknown): string | null {
  if (value && typeof value === "object" && "toDate" in value && typeof (value as { toDate: unknown }).toDate === "function") return toLocalIso((value as { toDate: () => Date }).toDate());
  if (value instanceof Date) return toLocalIso(value);
  if (typeof value === "string" && value) return localIsoFromString(value);
  return null;
}

export function planReviewDates(rows: ReviewRow[]): ReviewDatePlan {
  const plan: ReviewDatePlan = { checked: rows.length, replies: 0, patches: [], reports: [] };
  for (const { id, data } of rows) {
    const created = localOf(data.createdAt);
    const published = localOf(data.publishedAt);
    if (created && published && published.slice(0, 16) < created.slice(0, 16)) plan.reports.push(`[${id}] tayang ${published} lebih awal dari dibuat ${created}`);
    const reply = data.reply && typeof data.reply === "object" ? (data.reply as Record<string, unknown>) : null;
    if (!reply?.text) continue;
    plan.replies += 1;
    const at = localOf(reply.at);
    if (!at) {
      plan.reports.push(`[${id}] balasan tanpa tanggal`);
      continue;
    }
    if (typeof reply.at !== "string" || reply.at !== at) plan.patches.push({ id, replyAt: at, from: typeof reply.at === "string" ? reply.at : "timestamp" });
    if (created && at.slice(0, 16) < created.slice(0, 16)) plan.reports.push(`[${id}] balasan ${at} lebih awal dari ulasan ${created}`);
  }
  return plan;
}
