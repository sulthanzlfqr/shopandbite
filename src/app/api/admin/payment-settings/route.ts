import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { validateBankAccounts, validatePricingSettings } from "@/lib/payment-settings";
import { validateDadakanSettings } from "@/lib/dadakan";
import { validatePrioritasSettings } from "@/lib/prioritas";
import { validateAntriSettings } from "@/lib/antri";
import { validatePickupInfo, validateWaTemplates } from "@/lib/wa-templates";
import { validateAutoCompleteDays } from "@/lib/order-complete";
import { deleteObject, IMAGE_TYPES, presignPut, publicBucket, publicUrlFor } from "@/lib/r2";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { catalogChanged } from "@/lib/server/catalog-changes";
import { withQuota } from "@/lib/server/quota";

const MAX_SIZE = 3 * 1024 * 1024;
const QRIS_KEY = /^settings\/qris-\d{13}\.(jpg|png|webp)$/;

function qrisKeyFromUrl(url: string) {
  const base = publicUrlFor("");
  if (!url.startsWith(base)) return null;
  const key = url.slice(base.length);
  return QRIS_KEY.test(key) ? key : null;
}

async function authorize(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return jsonError(401, "Kamu perlu masuk dulu.");
  if (!isAdmin(token)) return jsonError(403, "Khusus owner.");
  return null;
}

async function postHandler(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  const body = (await readJson<{ contentType?: unknown; size?: unknown }>(request)) ?? {};
  const ext = typeof body.contentType === "string" ? IMAGE_TYPES[body.contentType] : undefined;
  if (!ext) return jsonError(400, "Format gambar QRIS harus JPG, PNG, atau WEBP.");
  if (typeof body.size !== "number" || !Number.isInteger(body.size) || body.size <= 0) return jsonError(400, "Ukuran file gak valid.");
  if (body.size > MAX_SIZE) return jsonError(400, "Ukuran gambar QRIS maksimal 3 MB.");
  const key = `settings/qris-${Date.now()}.${ext}`;
  const uploadUrl = await presignPut(publicBucket(), key, body.contentType as string, body.size, 300);
  return Response.json({ uploadUrl, publicUrl: publicUrlFor(key) });
}

async function patchHandler(request: Request) {
  const denied = await authorize(request);
  if (denied) return denied;
  const body = (await readJson<{ bankAccounts?: unknown; qrisImageUrl?: unknown; dadakan?: unknown; prioritas?: unknown; antri?: unknown; autoCompleteDays?: unknown; waTemplates?: unknown; waPickupInfo?: unknown; pricing?: unknown }>(request)) ?? {};
  const patch: Record<string, unknown> = {};

  if (body.bankAccounts !== undefined) {
    const accounts = validateBankAccounts(body.bankAccounts);
    if ("error" in accounts) return jsonError(400, accounts.error);
    patch.bankAccounts = accounts;
  }
  if (body.qrisImageUrl !== undefined) {
    if (body.qrisImageUrl === null) patch.qrisImageUrl = null;
    else if (typeof body.qrisImageUrl === "string" && qrisKeyFromUrl(body.qrisImageUrl)) patch.qrisImageUrl = body.qrisImageUrl;
    else return jsonError(400, "Gambar QRIS gak valid. Upload ulang ya.");
  }
  if (body.dadakan !== undefined) {
    const dadakan = validateDadakanSettings(body.dadakan);
    if ("error" in dadakan) return jsonError(400, dadakan.error as string);
    Object.assign(patch, dadakan);
  }
  if (body.prioritas !== undefined) {
    const prioritas = validatePrioritasSettings(body.prioritas);
    if ("error" in prioritas) return jsonError(400, prioritas.error as string);
    Object.assign(patch, prioritas);
  }
  if (body.antri !== undefined) {
    const antri = validateAntriSettings(body.antri);
    if ("error" in antri) return jsonError(400, antri.error as string);
    Object.assign(patch, antri);
  }
  if (body.autoCompleteDays !== undefined) {
    const days = validateAutoCompleteDays(body.autoCompleteDays);
    if ("error" in days) return jsonError(400, days.error);
    Object.assign(patch, days);
  }
  if (body.pricing !== undefined) {
    const pricing = validatePricingSettings(body.pricing);
    if ("error" in pricing) return jsonError(400, pricing.error);
    Object.assign(patch, pricing);
  }
  if (body.waTemplates !== undefined) {
    const templates = validateWaTemplates(body.waTemplates);
    if ("error" in templates) return jsonError(400, templates.error as string);
    patch.waTemplates = templates;
  }
  if (body.waPickupInfo !== undefined) {
    const info = validatePickupInfo(body.waPickupInfo);
    if (typeof info !== "string") return jsonError(400, info.error);
    patch.waPickupInfo = info;
  }
  if (!Object.keys(patch).length) return jsonError(400, "Gak ada perubahan yang dikirim.");

  const ref = adminDb().collection("settings").doc("public");
  const before = (await ref.get()).data()?.qrisImageUrl;
  await ref.set({ ...patch, updatedAt: FieldValue.serverTimestamp() }, { mergeFields: [...Object.keys(patch), "updatedAt"] });
  if ("qrisImageUrl" in patch && typeof before === "string" && before !== patch.qrisImageUrl) {
    const oldKey = qrisKeyFromUrl(before);
    if (oldKey) await deleteObject(publicBucket(), oldKey);
  }
  await catalogChanged({ settings: true }, { route: "/api/admin/payment-settings" });
  return Response.json({ ok: true });
}

export const POST = withQuota(postHandler);
export const PATCH = withQuota(patchHandler);
