import { randomInt, randomUUID } from "node:crypto";
import { FieldValue } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { toLocalIso } from "@/lib/data/convert";
import { deleteObject, headObject, IMAGE_TYPES, presignPut, privateBucket } from "@/lib/r2";
import { privateFileResponse } from "@/lib/server/private-file";
import { isAdmin, jsonError, readJson, verifyAdminRequest } from "@/lib/server/auth";
import { HttpError, loadReplacePricing, normalizeOrderId } from "@/lib/server/orders";
import { matchesKey, PACKING_STATUS, parseActualTotal, planFinish, planStart, planStockOut, shoppingExpense, type KeyMatch } from "@/lib/shopping";
import { combinedDateOf, combinedLabel, combinedMembers } from "@/lib/shopping-hub";
import { flexKeyInfo, isFlexKey, shoppingKeyOf } from "@/lib/dadakan";
import { newChargeId } from "@/lib/extra-charges";
import { handoverPatch } from "@/lib/order-complete";
import { parseAllocations, planShortage, shortageNotifyOrders } from "@/lib/shortage";
import { shoppingKeyLabel } from "@/lib/dadakan";
import { notifyAdmin } from "@/lib/server/notify";
import { after } from "next/server";
import type { Order, Product } from "@/lib/types";
import { withQuota } from "@/lib/server/quota";

const ID = /^[A-Za-z0-9_-]{1,100}$/;
const RECEIPT_MAX = 5 * 1024 * 1024;
const ACTIONS = ["start", "finish", "stock-out", "allocate", "receipt-upload", "set-actual"] as const;
type Action = (typeof ACTIONS)[number];

type Body = {
  action?: unknown;
  productId?: unknown;
  orderIds?: unknown;
  stockAction?: unknown;
  replacementId?: unknown;
  restaurantId?: unknown;
  contentType?: unknown;
  size?: unknown;
  amount?: unknown;
  receiptKey?: unknown;
  resolution?: unknown;
  note?: unknown;
  bought?: unknown;
  allocations?: unknown;
};

const receiptPattern = (batchId: string, restaurantId: string) =>
  new RegExp(`^receipts/${batchId}/${restaurantId}/[a-f0-9-]{36}\\.(jpg|png|webp)$`);

async function authorize(request: Request) {
  const token = await verifyAdminRequest(request);
  if (!token) return { error: jsonError(401, "Kamu perlu masuk dulu.") };
  if (!isAdmin(token)) return { error: jsonError(403, "Khusus owner.") };
  return { by: token.email ?? token.uid };
}

function toOrders(docs: FirebaseFirestore.QueryDocumentSnapshot[]) {
  return docs.map((d) => ({ ...(d.data() as Order), id: d.id }));
}

async function getHandler(request: Request, ctx: RouteContext<"/api/admin/shopping/[batchId]">) {
  const auth = await authorize(request);
  if ("error" in auth) return auth.error;
  const batchId = (await ctx.params).batchId;
  const restaurantId = new URL(request.url).searchParams.get("restaurant") ?? "";
  if (!ID.test(batchId) || !ID.test(restaurantId)) return jsonError(400, "Data gak valid.");
  const snap = await adminDb().collection("shopping").doc(batchId).get();
  const key = snap.data()?.restaurants?.[restaurantId]?.receipt?.key;
  if (typeof key !== "string" || !receiptPattern(batchId, restaurantId).test(key)) return jsonError(404, "Struk belum diupload.");
  return privateFileResponse(request, key);
}

async function postHandler(request: Request, ctx: RouteContext<"/api/admin/shopping/[batchId]">) {
  const auth = await authorize(request);
  if ("error" in auth) return auth.error;
  const { by } = auth;
  const batchId = (await ctx.params).batchId;
  if (!ID.test(batchId)) return jsonError(404, "Batch gak ketemu.");
  const body = (await readJson<Body>(request)) ?? {};
  const action = ACTIONS.includes(body.action as Action) ? (body.action as Action) : null;
  if (!action) return jsonError(400, "Aksi gak valid.");

  const db = adminDb();
  const flex = flexKeyInfo(batchId);
  const combinedDate = combinedDateOf(batchId);
  const dadakanDate = flex?.date ?? null;
  if (isFlexKey(batchId) && !flex) return jsonError(404, "Tanggal gak valid.");
  let batch: { id: string; number?: number } = { id: batchId };
  let members: string[] = [];
  if (combinedDate) {
    const sameDay = await db.collection("batches").where("shoppingDate", "==", combinedDate).get();
    members = combinedMembers(combinedDate, sameDay.docs.map((d) => ({ id: d.id, shoppingDate: combinedDate })));
  } else if (!dadakanDate) {
    const batchSnap = await db.collection("batches").doc(batchId).get();
    if (!batchSnap.exists) return jsonError(404, "Batch gak ketemu.");
    batch = { id: batchId, number: batchSnap.data()?.number as number | undefined };
  }
  const shoppingRef = db.collection("shopping").doc(batchId);
  const match: KeyMatch = combinedDate ? (k: string) => members.includes(k) : batchId;
  const queries = combinedDate
    ? [
        ...members.filter((k) => !flexKeyInfo(k)).map((k) => db.collection("orders").where("batchId", "==", k)),
        db.collection("orders").where("orderType", "==", "dadakan").where("confirmation.scheduledDate", "==", combinedDate),
        db.collection("orders").where("orderType", "==", "prioritas").where("confirmation.scheduledDate", "==", combinedDate),
      ]
    : [dadakanDate ? db.collection("orders").where("orderType", "==", flex!.type).where("confirmation.scheduledDate", "==", dadakanDate) : db.collection("orders").where("batchId", "==", batchId)];
  const loadOrders = async (tx: FirebaseFirestore.Transaction) => {
    const snaps = [];
    for (const q of queries) snaps.push(await tx.get(q));
    const seen = new Set<string>();
    return toOrders(snaps.flatMap((s) => s.docs)).filter((o) => (seen.has(o.id) ? false : (seen.add(o.id), true)));
  };
  const memberRefs = members.map((k) => db.collection("shopping").doc(k));
  const now = toLocalIso(new Date());

  try {
    if (action === "start") {
      const result = await db.runTransaction(async (tx) => {
        const orders = await loadOrders(tx);
        const state = await tx.get(shoppingRef);
        const memberStates = memberRefs.length ? await tx.getAll(...memberRefs) : [];
        const plan = planStart(orders, match);
        if (plan.start.length > 450) throw new HttpError(400, "Order kebanyakan buat diproses sekaligus.");
        for (const o of plan.start) tx.update(db.collection("orders").doc(o.id), { status: "shopping", updatedAt: FieldValue.serverTimestamp() });
        const started = state.data()?.startedAt ? {} : { startedAt: FieldValue.serverTimestamp(), startedBy: by };
        tx.set(shoppingRef, { batchId, ...started, finishedAt: null, finishedBy: null, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        const startedKeys = new Set(plan.start.map((o) => shoppingKeyOf(o)));
        memberStates.forEach((s, i) => {
          if (!startedKeys.has(members[i])) return;
          tx.set(memberRefs[i], { batchId: members[i], ...(s.data()?.startedAt ? {} : { startedAt: FieldValue.serverTimestamp(), startedBy: by }), finishedAt: null, finishedBy: null, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        });
        return { started: plan.start.length, unpaid: plan.unpaid.length, pendingCancel: plan.pendingCancel.length };
      });
      return Response.json(result);
    }

    let shortOrders: ReturnType<typeof shortageNotifyOrders> = [];
    if (action === "finish") {
      const result = await db.runTransaction(async (tx) => {
        const orders = await loadOrders(tx);
        const plan = planFinish(orders, match);
        shortOrders = shortageNotifyOrders(plan.finish);
        if (plan.finish.length > 450) throw new HttpError(400, "Order kebanyakan buat diproses sekaligus.");
        for (const o of plan.finish) tx.update(db.collection("orders").doc(o.id), { status: PACKING_STATUS, ...handoverPatch(o, PACKING_STATUS, now), updatedAt: FieldValue.serverTimestamp() });
        tx.set(shoppingRef, { batchId, finishedAt: FieldValue.serverTimestamp(), finishedBy: by, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        const finishedKeys = new Set(plan.finish.map((o) => shoppingKeyOf(o)));
        memberRefs.forEach((r, i) => {
          if (finishedKeys.has(members[i])) tx.set(r, { batchId: members[i], finishedAt: FieldValue.serverTimestamp(), finishedBy: by, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        });
        return { finished: plan.finish.length, status: PACKING_STATUS };
      });
      if (shortOrders.length) {
        const label = combinedDate ? combinedLabel(combinedDate) : dadakanDate ? shoppingKeyLabel(batchId, []) : batch.number ? `Batch #${batch.number}` : batchId;
        const orders = shortOrders;
        after(() => notifyAdmin({ type: "shortage", batchId, batchLabel: label, finishedAt: now, orders }));
      }
      return Response.json(result);
    }

    if (action === "stock-out") {
      if (!Array.isArray(body.orderIds) || body.orderIds.length === 0 || body.orderIds.length > 50) return jsonError(400, "Pilih 1 sampai 50 pesanan.");
      const ids = body.orderIds.map(normalizeOrderId);
      if (ids.some((id) => !id)) return jsonError(400, "Nomor pesanan gak valid.");
      let replacement: Product | undefined;
      if (body.stockAction === "replace") {
        if (typeof body.replacementId !== "string" || !ID.test(body.replacementId)) return jsonError(400, "Pilih produk pengganti.");
        const snap = await db.collection("products").doc(body.replacementId).get();
        replacement = snap.exists ? { ...(snap.data() as Product), id: snap.id } : undefined;
      }
      const pricing = replacement ? await loadReplacePricing(db, replacement.restaurantId) : undefined;
      const result = await db.runTransaction(async (tx) => {
        const refs = (ids as string[]).map((id) => db.collection("orders").doc(id));
        const snaps = await tx.getAll(...refs);
        const orders = snaps.filter((s) => s.exists && matchesKey(match, shoppingKeyOf(s.data() as Order))).map((s) => ({ ...(s.data() as Order), id: s.id }));
        const plan = planStockOut(orders, { productId: body.productId, orderIds: ids, action: body.stockAction, replacement, resolution: body.resolution, note: body.note, newChargeId: () => newChargeId(() => randomInt(0, 1_000_000_000) / 1_000_000_000), pricing }, by, now);
        if ("error" in plan) throw new HttpError(plan.status, plan.error);
        for (const u of plan.updates) tx.update(db.collection("orders").doc(u.orderId), { ...u.patch, updatedAt: FieldValue.serverTimestamp() });
        return { updated: plan.updates.length };
      });
      return Response.json(result);
    }

    if (action === "allocate") {
      if (typeof body.productId !== "string" || !ID.test(body.productId)) return jsonError(400, "Item gak valid.");
      const productId = body.productId;
      const allocations = parseAllocations(body.allocations);
      if (!allocations) return jsonError(400, "Daftar alokasi gak valid.");
      const ids = allocations.map((a) => normalizeOrderId(a.orderId));
      if (ids.some((id) => !id)) return jsonError(400, "Nomor pesanan gak valid.");
      const subIds = Array.from(new Set(allocations.flatMap((a) => (typeof a.substitute?.productId === "string" ? [a.substitute.productId] : []))));
      if (subIds.some((id) => !ID.test(id))) return jsonError(400, "Produk pengganti gak valid.");
      const subSnaps = subIds.length ? await db.getAll(...subIds.map((id) => db.collection("products").doc(id))) : [];
      const replacements = new Map(subSnaps.filter((s) => s.exists).map((s) => [s.id, { ...(s.data() as Product), id: s.id }]));
      const firstSub = replacements.values().next().value;
      const pricing = firstSub ? await loadReplacePricing(db, firstSub.restaurantId) : undefined;
      const result = await db.runTransaction(async (tx) => {
        const all = (await loadOrders(tx)).filter((o) => o.status === "shopping" && matchesKey(match, shoppingKeyOf(o)));
        await tx.get(shoppingRef);
        const plan = planShortage(all, { productId, bought: body.bought, allocations, replacements, pricing, newChargeId: () => newChargeId(() => randomInt(0, 1_000_000_000) / 1_000_000_000) }, by, now);

        if ("error" in plan) throw new HttpError(plan.status, plan.error);
        for (const u of plan.updates) tx.update(db.collection("orders").doc(u.orderId), { ...u.patch, updatedAt: FieldValue.serverTimestamp() });
        tx.set(shoppingRef, { batchId, items: { [productId]: { bought: plan.bought, done: true, allocated: true, updatedBy: by } }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
        return { updated: plan.updates.length };
      });
      return Response.json(result);
    }

    const restaurantId = typeof body.restaurantId === "string" && ID.test(body.restaurantId) ? body.restaurantId : null;
    if (!restaurantId) return jsonError(400, "Resto gak valid.");

    if (action === "receipt-upload") {
      const ext = typeof body.contentType === "string" ? IMAGE_TYPES[body.contentType] : undefined;
      if (!ext) return jsonError(400, "Foto struk harus JPG, PNG, atau WEBP.");
      if (typeof body.size !== "number" || !Number.isInteger(body.size) || body.size <= 0) return jsonError(400, "Ukuran file gak valid.");
      if (body.size > RECEIPT_MAX) return jsonError(400, "Foto struk maksimal 5 MB.");
      const key = `receipts/${batchId}/${restaurantId}/${randomUUID()}.${ext}`;
      const uploadUrl = await presignPut(privateBucket(), key, body.contentType as string, body.size, 300);
      return Response.json({ uploadUrl, key });
    }

    const parsed = parseActualTotal(body.amount);
    if ("error" in parsed) return jsonError(400, parsed.error);
    const restaurantSnap = await db.collection("restaurants").doc(restaurantId).get();
    if (!restaurantSnap.exists) return jsonError(404, "Resto gak ketemu.");
    const restaurant = { id: restaurantId, name: (restaurantSnap.data()?.name as string) || restaurantId };

    let receipt: { key: string; contentType: string; uploadedAt: string } | null | undefined;
    if (body.receiptKey === null) receipt = null;
    else if (body.receiptKey !== undefined) {
      if (typeof body.receiptKey !== "string" || !receiptPattern(batchId, restaurantId).test(body.receiptKey)) return jsonError(400, "Foto struk gak valid. Upload ulang ya.");
      const head = await headObject(privateBucket(), body.receiptKey);
      if (!head) return jsonError(400, "Foto struk belum keupload. Coba lagi ya.");
      receipt = { key: body.receiptKey, contentType: head.ContentType ?? "image/jpeg", uploadedAt: now };
    }

    const expense = shoppingExpense(batch, restaurant, parsed.amount);
    const expenseRef = db.collection("expenses").doc(expense.id);
    const oldKey = await db.runTransaction(async (tx) => {
      const state = await tx.get(shoppingRef);
      const existing = await tx.get(expenseRef);
      const before = state.data()?.restaurants?.[restaurantId]?.receipt?.key as string | undefined;
      const entry: Record<string, unknown> = { actualTotal: parsed.amount, updatedBy: by, updatedAt: now };
      if (receipt !== undefined) entry.receipt = receipt;
      tx.set(shoppingRef, { batchId, restaurants: { [restaurantId]: entry }, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      if (expense.data) tx.set(expenseRef, { ...expense.data, createdAt: existing.data()?.createdAt ?? FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      else if (existing.exists) tx.delete(expenseRef);
      return receipt !== undefined && before && before !== receipt?.key ? before : null;
    });
    if (oldKey) await deleteObject(privateBucket(), oldKey);
    return Response.json({ ok: true, expenseId: expense.data ? expense.id : null });
  } catch (err) {
    if (err instanceof HttpError) return jsonError(err.status, err.message);
    return jsonError(500, "Gagal menyimpan. Coba lagi ya.");
  }
}

export const GET = withQuota(getHandler);
export const POST = withQuota(postHandler);
