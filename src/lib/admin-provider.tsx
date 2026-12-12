"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { arrayRemove, arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, query, serverTimestamp, setDoc, where, writeBatch } from "firebase/firestore";
import { isFoodCategory } from "./food-categories";
import { apiFetch, errorMessage, uploadToSignedUrl } from "./api";
import { useAdminData } from "./data/admin-data";
import { useAdminCatalog, type LocalEdit } from "./data/catalog";
import type { CatalogChanges } from "./catalog-snapshot";
import { firestoreErrorMessage } from "./data/convert";
import { orderFromDoc, type OrderDoc } from "./data/order-doc";
import { ADMIN_ORDER_WINDOW_DAYS, useAdminOrders } from "./data/orders";
import { usePaymentSettings } from "./data/payment-settings";
import { useProofChecks } from "./data/proof-checks";
import { AWAITING_VERIFICATION } from "./proof/rules";
import { resolveFee } from "./fees";
import { firestore } from "./firebase/client";
import { putWithProgress } from "./image-canvas";
import { productImageUrls, restaurantImageUrls } from "./image-crop";
import { nextPosition } from "./positions";
import { useCatalogValue } from "./catalog-provider";
import { useBaseStore } from "./store";
import { openWaSheet } from "./wa-sheet";
import { validStatsStart } from "./stats-scope";
import { followUpForAction, followUpForProof, followUpForUpdate, type WaTemplateId } from "./wa-templates";
import { AdminContext, CatalogContext, OrdersContext, type AdminOrderAction, type AdminValue, type BulkOrderAction, type BulkOrderResult } from "./store-context";
import type { BankAccount, Batch, Expense, ImageKind, Order, Product, Restaurant } from "./types";

const ACTIVE_ONLY_PAGES = /^\/admin\/(antri|menu|products|restaurants|reviews|requests|vouchers|whatsapp|shopping|shopping-list)(\/|$)/;

export function needsOrderHistory(pathname: string | null) {
  return !!pathname && pathname.startsWith("/admin") && !ACTIVE_ONLY_PAGES.test(pathname);
}

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const ORDER_ID = /^SNB-\d{1,6}-[A-HJ-NP-Z2-9]{4}$/;

export type RevalidateTag = "catalog" | "reviews" | "requests";

export function revalidatePublic(tags: RevalidateTag[]) {
  return apiFetch("/api/admin/revalidate", "POST", { tags }).catch(() => null);
}

export async function publishCatalogChange(changes: CatalogChanges) {
  const res = await apiFetch<{ version?: number | null }>("/api/admin/revalidate", "POST", { changes });
  return typeof res.version === "number" ? res.version : null;
}

export function AdminProvider({ children }: { children: React.ReactNode }) {
  const { notify, removeFromCartWhere } = useBaseStore();
  const live = useAdminCatalog(true, notify);
  const { paymentSettings, paymentSettingsReady } = usePaymentSettings();
  const recent = useAdminOrders(true, notify);
  const adminData = useAdminData(true, notify);
  const pathname = usePathname();
  const wantHistory = needsOrderHistory(pathname);
  const { loadHistory, refreshHistory } = recent;
  useEffect(() => {
    if (wantHistory) loadHistory();
  }, [wantHistory, loadHistory]);
  const [extra, setExtra] = useState<Order[]>([]);

  const raw = useMemo(() => ({ restaurants: live.restaurants, products: live.products, batches: live.batches, paymentSettings }), [live.restaurants, live.products, live.batches, paymentSettings]);
  const catalog = useCatalogValue(raw, { ready: live.catalogReady, paymentReady: paymentSettingsReady });

  const [proofFocus, setProofFocus] = useState<string | null>(null);
  const baseOrders = useMemo(() => {
    if (!extra.length) return recent.orders;
    const ids = new Set(recent.orders.map((o) => o.id));
    return [...recent.orders, ...extra.filter((o) => !ids.has(o.id))];
  }, [recent.orders, extra]);
  const watchedProofIds = useMemo(() => {
    const ids = baseOrders.filter((o) => o.status !== "cancelled" && AWAITING_VERIFICATION.includes(o.paymentStatus)).map((o) => o.id);
    if (proofFocus) ids.unshift(proofFocus);
    return ids;
  }, [baseOrders, proofFocus]);
  const proofChecks = useProofChecks(watchedProofIds);
  const orders = useMemo(
    () => baseOrders.map((o) => {
      const entry = proofChecks[o.id];
      return entry ? { ...o, proofCheck: entry.check ?? o.proofCheck ?? null } : o;
    }),
    [baseOrders, proofChecks],
  );

  const stateRef = useRef({ restaurants: catalog.restaurants, products: catalog.products, rawProducts: catalog.rawProducts, batches: catalog.batches, orders });
  useEffect(() => {
    stateRef.current = { restaurants: catalog.restaurants, products: catalog.products, rawProducts: catalog.rawProducts, batches: catalog.batches, orders };
  }, [catalog.restaurants, catalog.products, catalog.rawProducts, catalog.batches, orders]);

  const offerWa = useCallback(
    (id: string, templateId: WaTemplateId | null) => {
      if (!templateId) return;
      openWaSheet({ orderIds: [id], templateId, followUp: true });
    },
    [],
  );

  const fail = useCallback((fallback: string) => (err: unknown) => notify(firestoreErrorMessage(err, fallback)), [notify]);
  const applyLocal = live.applyLocal;
  const refreshCatalog = useCallback(
    async (changes: CatalogChanges, settle: (version?: number | null | "discard") => void) => {
      try {
        settle(await publishCatalogChange(changes));
      } catch (err) {
        settle(null);
        notify(errorMessage(err, "Perubahan tersimpan, tapi halaman toko belum ke-update. Coba simpan ulang ya."));
      }
    },
    [notify],
  );

  const lookupOrder = useCallback(async (raw: string) => {
    const id = raw.trim().toUpperCase();
    if (!ORDER_ID.test(id)) return null;
    const known = stateRef.current.orders.find((o) => o.id === id);
    if (known) return known;
    const snap = await getDoc(doc(firestore(), "orders", id));
    if (!snap.exists()) return null;
    const order = orderFromDoc(snap.id, snap.data({ serverTimestamps: "estimate" }) as OrderDoc);
    setExtra((list) => [...list.filter((o) => o.id !== order.id), order]);
    return order;
  }, []);

  const extraRef = useRef(extra);
  useEffect(() => {
    extraRef.current = extra;
  }, [extra]);

  const refreshExtra = useCallback(async (id: string) => {
    await refreshHistory(id).catch(() => null);
    if (!extraRef.current.some((o) => o.id === id)) return;
    const snap = await getDoc(doc(firestore(), "orders", id));
    if (!snap.exists()) return;
    const order = orderFromDoc(snap.id, snap.data({ serverTimestamps: "estimate" }) as OrderDoc);
    setExtra((list) => list.map((o) => (o.id === id ? order : o)));
  }, [refreshHistory]);

  const updateOrder = useCallback(
    (id: string, patch: Partial<Order>, options?: { confirmOutstanding?: boolean }) => {
      const body: Record<string, unknown> = { action: "update" };
      if (options?.confirmOutstanding) body.confirmOutstanding = true;
      if (patch.status) body.status = patch.status;
      if (patch.paymentStatus) body.paymentStatus = patch.paymentStatus;
      if ("proofUploaded" in patch) body.proofUploaded = !!patch.proofUploaded;
      if ("courierTracking" in patch) body.courierTracking = patch.courierTracking || null;
      if ("courierName" in patch) body.courierName = patch.courierName || null;
      if ("trackingUrl" in patch) body.trackingUrl = patch.trackingUrl || null;
      const order = stateRef.current.orders.find((o) => o.id === id);
      apiFetch(`/api/admin/orders/${encodeURIComponent(id)}`, "POST", body)
        .then(() => {
          if (order) offerWa(id, followUpForUpdate(order, { status: patch.status, paymentStatus: patch.paymentStatus }));
          return refreshExtra(id);
        })
        .catch((err) => notify(errorMessage(err, "Gagal memperbarui order")));
    },
    [notify, refreshExtra, offerWa],
  );

  const adminOrderAction = useCallback(
    async (id: string, action: AdminOrderAction) => {
      const before = stateRef.current.orders.find((o) => o.id === id);
      await apiFetch(`/api/admin/orders/${encodeURIComponent(id)}`, "POST", action);
      const pricier = action.action === "replace-item" && (stateRef.current.products.find((p) => p.id === action.replacementId)?.price ?? 0) > (before?.items.find((i) => i.productId === action.productId)?.price ?? Infinity);
      offerWa(id, pricier ? "a-extra-charge" : followUpForAction(action as { action: string; queueStatus?: string; approve?: boolean }));
      await refreshExtra(id).catch(() => null);
    },
    [refreshExtra, offerWa],
  );

  const bulkOrders = useCallback(async (action: BulkOrderAction, ids: string[], confirm?: string) => {
    const res = await apiFetch<{ results: BulkOrderResult[] }>("/api/admin/orders/bulk", "POST", { action, ids, confirm });
    return res.results;
  }, []);

  const deleteOrder = useCallback(async (id: string, confirm: string) => {
    await apiFetch(`/api/admin/orders/${encodeURIComponent(id)}`, "DELETE", { confirm });
  }, []);

  const saveBankAccounts = useCallback(async (accounts: BankAccount[]) => {
    await apiFetch("/api/admin/payment-settings", "PATCH", { bankAccounts: accounts });
  }, []);

  const saveWaSettings = useCallback(async (input: { waTemplates?: Record<string, string>; waPickupInfo?: string }) => {
    await apiFetch("/api/admin/payment-settings", "PATCH", input);
  }, []);

  const uploadQris = useCallback(async (file: File) => {
    if (!IMAGE_TYPES.includes(file.type)) throw new Error("Format gambar QRIS harus JPG, PNG, atau WEBP.");
    if (file.size > 3 * 1024 * 1024) throw new Error("Ukuran gambar QRIS maksimal 3 MB.");
    const { uploadUrl, publicUrl } = await apiFetch<{ uploadUrl: string; publicUrl: string }>("/api/admin/payment-settings", "POST", { contentType: file.type, size: file.size });
    await uploadToSignedUrl(uploadUrl, file);
    await apiFetch("/api/admin/payment-settings", "PATCH", { qrisImageUrl: publicUrl });
  }, []);

  const removeQris = useCallback(async () => {
    await apiFetch("/api/admin/payment-settings", "PATCH", { qrisImageUrl: null });
  }, []);

  const getProofUrl = useCallback(async (id: string) => {
    const { url } = await apiFetch<{ url: string }>(`/api/orders/${encodeURIComponent(id)}/proof-url`, "GET");
    return url;
  }, []);

  const recheckProof = useCallback(async (id: string) => {
    const { status } = await apiFetch<{ status: string }>(`/api/orders/${encodeURIComponent(id)}/proof/check`, "POST", {});
    return status;
  }, []);

  const adminUploadProof = useCallback(
    async (id: string, file: File) => {
      if (!IMAGE_TYPES.includes(file.type)) throw new Error("Format file harus JPG, PNG, atau WEBP.");
      if (file.size > 5 * 1024 * 1024) throw new Error("Ukuran file maksimal 5 MB.");
      const path = `/api/admin/orders/${encodeURIComponent(id)}/proof`;
      const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>(path, "POST", { contentType: file.type, size: file.size });
      await uploadToSignedUrl(uploadUrl, file);
      await apiFetch(path, "PUT", { key });
      await refreshExtra(id).catch(() => null);
      const status = await recheckProof(id).catch(() => null);
      await refreshExtra(id).catch(() => null);
      return status;
    },
    [recheckProof, refreshExtra],
  );

  const chargePath = (id: string, chargeId: string) => `/api/orders/${encodeURIComponent(id)}/charges/${encodeURIComponent(chargeId)}`;

  const getChargeProofUrl = useCallback(async (id: string, chargeId: string) => {
    const { url } = await apiFetch<{ url: string }>(`${chargePath(id, chargeId)}/proof`, "GET");
    return url;
  }, []);

  const recheckCharge = useCallback(async (id: string, chargeId: string) => {
    const { status } = await apiFetch<{ status: string }>(`${chargePath(id, chargeId)}/check`, "POST", {});
    await refreshExtra(id).catch(() => null);
    return status;
  }, [refreshExtra]);

  const reviewCharge = useCallback(async (id: string, chargeId: string, action: "approve" | "reject", reason?: string) => {
    await apiFetch(`${chargePath(id, chargeId)}/review`, "POST", { action, reason });
    await refreshExtra(id).catch(() => null);
  }, [refreshExtra]);

  const adminUploadChargeProof = useCallback(
    async (id: string, chargeId: string, file: File) => {
      if (!IMAGE_TYPES.includes(file.type)) throw new Error("Format file harus JPG, PNG, atau WEBP.");
      if (file.size > 5 * 1024 * 1024) throw new Error("Ukuran file maksimal 5 MB.");
      const path = `${chargePath(id, chargeId)}/proof`;
      const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>(path, "POST", { contentType: file.type, size: file.size });
      await uploadToSignedUrl(uploadUrl, file);
      await apiFetch(path, "PUT", { key });
      return recheckCharge(id, chargeId).catch(() => null);
    },
    [recheckCharge],
  );

  const reviewProof = useCallback(
    async (id: string, action: "approve" | "reject", reason?: string) => {
      await apiFetch(`/api/orders/${encodeURIComponent(id)}/proof/review`, "POST", { action, reason });
      const order = stateRef.current.orders.find((o) => o.id === id);
      offerWa(id, action === "approve" && order?.orderType === "antri" ? "a-antri-scheduled" : followUpForProof(action));
    },
    [offerWa],
  );

  const savePaymentRecipients = useCallback(
    (names: string[]) => {
      setDoc(doc(firestore(), "settings", "payment"), { paymentRecipientNames: names, updatedAt: serverTimestamp() }, { merge: true }).catch(fail("Gagal menyimpan nama penerima"));
    },
    [fail],
  );

  const saveStatsStartDate = useCallback(async (date: string) => {
    if (!validStatsStart(date)) throw new Error("Tanggal mulai statistik gak valid.");
    await setDoc(doc(firestore(), "settings", "payment"), { statsStartDate: date, updatedAt: serverTimestamp() }, { merge: true });
  }, []);

  const uploadPublicImage = useCallback(async (kind: ImageKind, variant: "crop" | "original", blob: Blob, onProgress?: (loaded: number) => void) => {
    const { uploadUrl, publicUrl } = await apiFetch<{ uploadUrl: string; publicUrl: string }>("/api/admin/images", "POST", { kind, variant, contentType: blob.type, size: blob.size });
    await putWithProgress(uploadUrl, blob, onProgress ?? (() => {}));
    return publicUrl;
  }, []);

  const discardImages = useCallback((urls: string[]) => {
    const list = Array.from(new Set(urls.filter(Boolean)));
    for (let i = 0; i < list.length; i += 12) {
      apiFetch("/api/admin/images", "DELETE", { urls: list.slice(i, i + 12) }).catch(() => null);
    }
  }, []);

  const saveRestaurant = useCallback(
    (restaurant: Restaurant, discard: string[] = []) => {
      const list = stateRef.current.restaurants;
      const exists = list.some((r) => r.id === restaurant.id);
      const data = { ...restaurant, viral: !!restaurant.viral, position: exists ? restaurant.position : nextPosition(list) };
      const db = firestore();
      const stale = stateRef.current.rawProducts
        .filter((p) => p.restaurantId === restaurant.id)
        .map((p) => ({ p, fee: resolveFee(p, restaurant) }))
        .filter(({ p, fee }) => p.jastipFee !== fee.amount || p.feeUnit !== fee.unit);
      const settle = applyLocal([{ name: "restaurants", id: restaurant.id, doc: data }, ...stale.map(({ p, fee }): LocalEdit => ({ name: "products", id: p.id, doc: { id: p.id, jastipFee: fee.amount, feeUnit: fee.unit } as Product }))]);
      (async () => {
        await setDoc(doc(db, "restaurants", restaurant.id), data);
        for (let i = 0; i < stale.length; i += 400) {
          const batch = writeBatch(db);
          stale.slice(i, i + 400).forEach(({ p, fee }) => batch.update(doc(db, "products", p.id), { jastipFee: fee.amount, feeUnit: fee.unit }));
          await batch.commit();
        }
        await refreshCatalog({ restaurants: [restaurant.id], products: stale.map(({ p }) => p.id) }, settle);
        if (discard.length) discardImages(discard);
      })().catch((err) => {
        settle("discard");
        fail("Gagal menyimpan resto")(err);
      });
    },
    [fail, discardImages, refreshCatalog, applyLocal],
  );

  const deleteRestaurant = useCallback(
    (id: string) => {
      const db = firestore();
      const owned = stateRef.current.products.filter((p) => p.restaurantId === id);
      const productIds = owned.map((p) => p.id);
      const restaurant = stateRef.current.restaurants.find((r) => r.id === id);
      const images = [...(restaurant ? restaurantImageUrls(restaurant) : []), ...owned.flatMap(productImageUrls)];
      removeFromCartWhere((c) => productIds.includes(c.productId));
      const settle = applyLocal([{ name: "restaurants", id, doc: null }, ...productIds.map((pid): LocalEdit => ({ name: "products", id: pid, doc: null }))]);
      (async () => {
        const snap = await getDocs(query(collection(db, "products"), where("restaurantId", "==", id)));
        const refs = [doc(db, "restaurants", id), ...snap.docs.map((d) => d.ref)];
        for (let i = 0; i < refs.length; i += 400) {
          const batch = writeBatch(db);
          refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
          await batch.commit();
        }
        await refreshCatalog({ restaurants: [id], products: Array.from(new Set([...productIds, ...snap.docs.map((d) => d.id)])) }, settle);
        if (images.length) discardImages(images);
      })().catch((err) => {
        settle("discard");
        fail("Gagal menghapus resto")(err);
      });
    },
    [fail, discardImages, removeFromCartWhere, refreshCatalog, applyLocal],
  );

  const saveProduct = useCallback(
    (product: Product, discard: string[] = []) => {
      const list = stateRef.current.products;
      const exists = list.some((p) => p.id === product.id);
      const restaurant = stateRef.current.restaurants.find((r) => r.id === product.restaurantId);
      const fee = resolveFee(product, restaurant);
      const data = {
        ...product,
        feeOverride: product.feeOverride ?? null,
        isBundle: !!product.isBundle,
        isDrink: !!product.isDrink,
        feeGroupId: product.feeGroupId ?? null,

        foodCategory: isFoodCategory(product.foodCategory) ? product.foodCategory : null,
        viral: !!product.viral,
        jastipFee: fee.amount,
        feeUnit: fee.unit,
        position: exists ? product.position : nextPosition(list),
      };
      const settle = applyLocal([{ name: "products", id: product.id, doc: data }]);
      setDoc(doc(firestore(), "products", product.id), data)
        .then(async () => {
          await refreshCatalog({ products: [product.id] }, settle);
          if (discard.length) discardImages(discard);
        })
        .catch((err) => {
          settle("discard");
          fail("Gagal menyimpan menu")(err);
        });
    },
    [fail, discardImages, refreshCatalog, applyLocal],
  );

  const setProductsFeeGroup = useCallback(
    async (ids: string[], feeGroupId: string | null) => {
      const db = firestore();
      const list = stateRef.current.rawProducts.filter((p) => ids.includes(p.id));
      const settle = applyLocal(
        list.map((p): LocalEdit => {
          const fee = resolveFee({ ...p, feeGroupId }, stateRef.current.restaurants.find((r) => r.id === p.restaurantId));
          return { name: "products", id: p.id, doc: { id: p.id, feeGroupId: feeGroupId ?? null, jastipFee: fee.amount, feeUnit: fee.unit } as unknown as Product };
        }),
      );
      try {
        for (let i = 0; i < list.length; i += 400) {
          const batch = writeBatch(db);
          list.slice(i, i + 400).forEach((p) => {
            const restaurant = stateRef.current.restaurants.find((r) => r.id === p.restaurantId);
            const fee = resolveFee({ ...p, feeGroupId }, restaurant);
            batch.update(doc(db, "products", p.id), { feeGroupId: feeGroupId ?? null, jastipFee: fee.amount, feeUnit: fee.unit });
          });
          await batch.commit();
        }
        await refreshCatalog({ products: list.map((p) => p.id) }, settle);
      } catch (err) {
        settle("discard");
        fail("Gagal memasang grup biaya jasa")(err);
        throw err;
      }
    },
    [fail, refreshCatalog, applyLocal],
  );

  const clearFeeOverrides = useCallback(
    async (ids: string[]) => {
      const db = firestore();
      const list = stateRef.current.rawProducts.filter((p) => ids.includes(p.id));
      const fees = new Map(list.map((p) => [p.id, resolveFee({ ...p, feeOverride: null }, stateRef.current.restaurants.find((r) => r.id === p.restaurantId))]));
      const patchOf = (id: string) => ({ feeOverride: null, jastipFee: fees.get(id)!.amount, feeUnit: fees.get(id)!.unit });
      const settle = applyLocal(list.map((p): LocalEdit => ({ name: "products", id: p.id, doc: { id: p.id, ...patchOf(p.id) } as unknown as Product })));
      try {
        for (let i = 0; i < list.length; i += 400) {
          const batch = writeBatch(db);
          list.slice(i, i + 400).forEach((p) => batch.update(doc(db, "products", p.id), patchOf(p.id)));
          await batch.commit();
        }
        await refreshCatalog({ products: list.map((p) => p.id) }, settle);
      } catch (err) {
        settle("discard");
        fail("Gagal memakai tarif grup")(err);
        throw err;
      }
    },
    [fail, refreshCatalog, applyLocal],
  );

  const deleteProduct = useCallback(
    (id: string) => {
      const product = stateRef.current.products.find((p) => p.id === id);
      removeFromCartWhere((c) => c.productId === id);
      const settle = applyLocal([{ name: "products", id, doc: null }]);
      deleteDoc(doc(firestore(), "products", id))
        .then(async () => {
          await refreshCatalog({ products: [id] }, settle);
          if (product) discardImages(productImageUrls(product));
        })
        .catch((err) => {
          settle("discard");
          fail("Gagal menghapus menu")(err);
        });
    },
    [fail, discardImages, removeFromCartWhere, refreshCatalog, applyLocal],
  );

  const saveBatch = useCallback(
    async (batch: Batch) => {
      const body = {
        id: batch.id || null,
        number: batch.number,
        name: batch.name,
        shoppingDate: batch.shoppingDate,
        deadline: batch.deadline,
        status: batch.status,
        capacity: batch.capacity,
        restaurantIds: batch.restaurantIds ?? stateRef.current.restaurants.map((r) => r.id),
      };
      try {
        await apiFetch("/api/admin/batches", "POST", body);
        return true;
      } catch (err) {
        notify(errorMessage(err, "Gagal menyimpan batch"));
        return false;
      }
    },
    [notify],
  );

  const deleteBatch = useCallback(
    async (id: string) => {
      try {
        await apiFetch("/api/admin/batches", "DELETE", { id });
        removeFromCartWhere((c) => c.batchId === id);
        return true;
      } catch (err) {
        notify(errorMessage(err, "Gagal menghapus batch"));
        return false;
      }
    },
    [notify, removeFromCartWhere],
  );

  const checklistRef = useRef(adminData.checklist);
  useEffect(() => {
    checklistRef.current = adminData.checklist;
  }, [adminData.checklist]);

  const toggleChecklist = useCallback(
    (batchId: string, key: string) => {
      const done = (checklistRef.current[batchId] ?? []).includes(key);
      setDoc(doc(firestore(), "settings", "checklist"), { [batchId]: done ? arrayRemove(key) : arrayUnion(key) }, { merge: true }).catch(fail("Gagal menyimpan ceklis"));
    },
    [fail],
  );

  const resetChecklist = useCallback(
    (batchId: string) => {
      setDoc(doc(firestore(), "settings", "checklist"), { [batchId]: [] }, { merge: true }).catch(fail("Gagal mereset ceklis"));
    },
    [fail],
  );

  const addExpense = useCallback(
    (expense: Expense) => {
      setDoc(doc(firestore(), "expenses", expense.id), { label: expense.label, amount: expense.amount, batchId: expense.batchId ?? null, createdAt: serverTimestamp() }).catch(
        fail("Gagal menambah pengeluaran"),
      );
    },
    [fail],
  );

  const removeExpense = useCallback(
    (id: string) => {
      deleteDoc(doc(firestore(), "expenses", id)).catch(fail("Gagal menghapus pengeluaran"));
    },
    [fail],
  );

  const admin: AdminValue = {
    adminVerified: true,
    expenses: adminData.expenses,
    checklist: adminData.checklist,
    paymentRecipientNames: adminData.paymentRecipientNames,
    statsStartDate: adminData.statsStartDate,
    saveStatsStartDate,
    orderWindowDays: ADMIN_ORDER_WINDOW_DAYS,
    lookupOrder,
    focusProofCheck: setProofFocus,
    updateOrder,
    getChargeProofUrl,
    recheckCharge,
    reviewCharge,
    adminUploadChargeProof,
    adminOrderAction,
    bulkOrders,
    deleteOrder,
    saveBankAccounts,
    saveWaSettings,
    uploadQris,
    removeQris,
    getProofUrl,
    recheckProof,
    adminUploadProof,
    reviewProof,
    savePaymentRecipients,
    uploadPublicImage,
    discardImages,
    saveRestaurant,
    deleteRestaurant,
    saveProduct,
    setProductsFeeGroup,
    clearFeeOverrides,
    deleteProduct,
    saveBatch,
    deleteBatch,
    toggleChecklist,
    resetChecklist,
    addExpense,
    removeExpense,
  };

  const ordersValue = useMemo(() => ({ orders, ordersReady: recent.ready }), [orders, recent.ready]);

  return (
    <AdminContext.Provider value={admin}>
      <CatalogContext.Provider value={catalog}>
        <OrdersContext.Provider value={ordersValue}>{children}</OrdersContext.Provider>
      </CatalogContext.Provider>
    </AdminContext.Provider>
  );
}
