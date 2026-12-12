"use client";

import { useCallback, useContext, useEffect, useRef, useState } from "react";
import { apiFetch, errorMessage, uploadToSignedUrl } from "./api";
import { useSession } from "./data/session";
import { parsePaymentSettings } from "./payment-settings";
import { EMPTY_CART_TOTALS } from "./cart-check";
import { bumpCart } from "./cart-bump";
import { TERMS_VERSION } from "./terms";
import { ANTRI_TERMS_VERSION } from "./antri";
import { isSelection } from "./modifiers";
import { useMounted } from "./use-mounted";
import { UPLOAD_PROGRESS, uploadPercent } from "./proof/upload-flow";
import { DEFAULT_STATS_START } from "./stats-scope";
import { AdminContext, BaseContext, CatalogContext, OrdersContext, type AdminValue, type BaseValue, type CatalogValue, type NewOrderInput, type NewQueueOrderInput, type ToastAction, type ToastState } from "./store-context";
import { CART_NOTES_KEY, readStoredNotes, withNote, type RestaurantNotes } from "./restaurant-notes";
import type { CartItem, PaymentMethod } from "./types";

export type { AdminOrderAction, ToastAction, CartLine, NewOrderInput, NewQueueOrderInput } from "./store-context";

const CART_KEY = "shopandbite-cart-v1";
const BOX_KEY = "shopandbite-box-v1";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_QTY = 20;

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [boxRestaurantIds, setBoxRestaurantIds] = useState<string[]>([]);
  const [cartNotes, setCartNotes] = useState<RestaurantNotes>({});
  const [cartLoaded, setCartLoaded] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingAction = useRef<{ action: ToastAction; at: number } | null>(null);

  const showToast = useCallback((next: ToastState) => {
    setToast(next);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), next.action ? 7000 : 2400);
  }, []);

  const notify = useCallback(
    (message: string, action?: ToastAction) => {
      const pending = pendingAction.current;
      const carried = !action && pending && performance.now() - pending.at < 2500 ? pending.action : undefined;
      pendingAction.current = null;
      showToast({ message, action: action ?? carried });
    },
    [showToast],
  );

  const offerToastAction = useCallback(
    (action: ToastAction) => {
      pendingAction.current = { action, at: performance.now() };
      setToast((current) => {
        const next = { message: current?.message ?? "Tersimpan", action };
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => setToast(null), 7000);
        return next;
      });
    },
    [],
  );

  const session = useSession(notify);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CART_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as unknown;
        if (Array.isArray(saved)) setCart(saved.filter((c) => c && typeof c.productId === "string" && typeof c.batchId === "string" && typeof c.qty === "number").map((c) => (isSelection(c.modifiers) ? c : { productId: c.productId, batchId: c.batchId, qty: c.qty })));
      }
      const rawBox = localStorage.getItem(BOX_KEY);
      if (rawBox) {
        const saved = JSON.parse(rawBox) as unknown;
        if (Array.isArray(saved)) setBoxRestaurantIds(saved.filter((id): id is string => typeof id === "string"));
      }
    } catch {}
    try {
      setCartNotes(readStoredNotes(localStorage.getItem(CART_NOTES_KEY)));
    } catch {}
    setCartLoaded(true);
  }, []);

  useEffect(() => {
    if (!cartLoaded) return;
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
      localStorage.setItem(BOX_KEY, JSON.stringify(boxRestaurantIds));
    } catch {}
  }, [cart, boxRestaurantIds, cartLoaded]);

  useEffect(() => {
    if (!cartLoaded) return;
    try {
      if (Object.keys(cartNotes).length) localStorage.setItem(CART_NOTES_KEY, JSON.stringify(cartNotes));
      else localStorage.removeItem(CART_NOTES_KEY);
    } catch {}
  }, [cartNotes, cartLoaded]);

  const addToCart = useCallback(
    (productId: string, batchId: string, qty = 1, name?: string, modifiers?: Record<string, string[]>) => {
      setCart((list) => {
        const existing = list.find((c) => c.productId === productId);
        const mods = modifiers ? { modifiers } : {};
        return existing
          ? list.map((c) => (c.productId === productId ? { ...c, ...mods, batchId, qty: Math.min(c.qty + qty, MAX_QTY) } : c))
          : [...list, { productId, batchId, qty, ...mods }];
      });
      bumpCart();
      notify(`${name ?? "Produk"} masuk keranjang`);
    },
    [notify],
  );

  const addManyToCart = useCallback(
    (lines: { productId: string; qty: number }[], batchId: string) => {
      if (!lines.length) return;
      setCart((list) => {
        let next = list;
        for (const line of lines) {
          const existing = next.find((c) => c.productId === line.productId);
          next = existing
            ? next.map((c) => (c.productId === line.productId ? { ...c, batchId, qty: Math.min(c.qty + line.qty, MAX_QTY) } : c))
            : [...next, { productId: line.productId, batchId, qty: Math.min(line.qty, MAX_QTY) }];
        }
        return next;
      });
      bumpCart();
      notify(`${lines.length} menu masuk keranjang`);
    },
    [notify],
  );

  const setCartModifiers = useCallback((productId: string, modifiers: Record<string, string[]>) => {
    setCart((list) => list.map((c) => (c.productId === productId ? { ...c, modifiers } : c)));
  }, []);

  const setQty = useCallback((productId: string, qty: number) => {
    setCart((list) => list.map((c) => (c.productId === productId ? { ...c, qty: Math.max(1, Math.min(qty, MAX_QTY)) } : c)));
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((list) => list.filter((c) => c.productId !== productId));
  }, []);

  const removeFromCartWhere = useCallback((match: (item: CartItem) => boolean) => {
    setCart((list) => list.filter((c) => !match(c)));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setBoxRestaurantIds([]);
    setCartNotes({});
  }, []);

  const setCartNote = useCallback((restaurantId: string, text: string) => {
    setCartNotes((notes) => withNote(notes, restaurantId, text));
  }, []);

  const setUseBox = useCallback((restaurantId: string, on: boolean) => {
    setBoxRestaurantIds((list) => (on ? Array.from(new Set([...list, restaurantId])) : list.filter((id) => id !== restaurantId)));
  }, []);

  const stateRef = useRef({ cart, boxRestaurantIds, cartNotes });
  useEffect(() => {
    stateRef.current = { cart, boxRestaurantIds, cartNotes };
  }, [cart, boxRestaurantIds, cartNotes]);

  const createOrder = useCallback(async (input: NewOrderInput) => {
    const { cart: current, boxRestaurantIds: boxIds, cartNotes: notes } = stateRef.current;
    const { id } = await apiFetch<{ id: string }>("/api/orders", "POST", {
      customerName: input.customerName,
      whatsapp: input.whatsapp,
      delivery: input.delivery,
      addressId: input.delivery === "courier" ? input.address?.id : undefined,
      orderType: input.orderType,
      batchId: input.batchId,
      requestedDate: input.requestedDate,
      deliverBy: input.deliverBy,
      notes: input.notes,
      restaurantNotes: notes,
      paymentMethod: input.paymentMethod,
      termsAccepted: input.termsAccepted,
      termsVersion: TERMS_VERSION,
      items: current.map((c) => ({ productId: c.productId, qty: c.qty, ...(c.modifiers ? { modifiers: c.modifiers } : {}) })),
      boxRestaurantIds: boxIds,
      voucherCode: input.voucherCode || undefined,
    });
    setCart([]);
    setBoxRestaurantIds([]);
    setCartNotes({});
    return id;
  }, []);

  const createQueueOrder = useCallback(async (input: NewQueueOrderInput) => {
    const { id } = await apiFetch<{ id: string }>("/api/queue-orders", "POST", { ...input, antriTermsAccepted: true, antriTermsVersion: ANTRI_TERMS_VERSION });
    return id;
  }, []);

  const setOrderPayment = useCallback(
    async (id: string, method: PaymentMethod) => {
      try {
        await apiFetch(`/api/orders/${encodeURIComponent(id)}/payment`, "PATCH", { paymentMethod: method });
      } catch (err) {
        notify(errorMessage(err, "Gagal mengganti metode pembayaran"));
      }
    },
    [notify],
  );

  const requestCancel = useCallback(async (id: string, reason: string) => {
    await apiFetch(`/api/orders/${encodeURIComponent(id)}/cancel`, "POST", { reason });
  }, []);

  const editOrder = useCallback(async (id: string, patch: { notes?: string; addressId?: string }) => {
    await apiFetch(`/api/orders/${encodeURIComponent(id)}`, "PATCH", patch);
  }, []);

  const uploadProof = useCallback(async (id: string, file: File, onProgress?: (percent: number) => void) => {
    if (!IMAGE_TYPES.includes(file.type)) throw new Error("Format file harus JPG, PNG, atau WEBP.");
    if (file.size > 5 * 1024 * 1024) throw new Error("Ukuran file maksimal 5 MB.");
    const path = `/api/orders/${encodeURIComponent(id)}/proof`;
    onProgress?.(UPLOAD_PROGRESS.start);
    const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>(path, "POST", { contentType: file.type, size: file.size });
    await uploadToSignedUrl(uploadUrl, file, onProgress ? (f) => onProgress(uploadPercent(f)) : undefined);
    await apiFetch(path, "PUT", { key });
    onProgress?.(UPLOAD_PROGRESS.saved);
    await apiFetch(`${path}/check`, "POST", {}).catch(() => null);
    onProgress?.(100);
  }, []);

  const uploadChargeProof = useCallback(async (id: string, chargeId: string, file: File, onProgress?: (percent: number) => void) => {
    if (!IMAGE_TYPES.includes(file.type)) throw new Error("Format file harus JPG, PNG, atau WEBP.");
    if (file.size > 5 * 1024 * 1024) throw new Error("Ukuran file maksimal 5 MB.");
    const path = `/api/orders/${encodeURIComponent(id)}/charges/${encodeURIComponent(chargeId)}`;
    onProgress?.(UPLOAD_PROGRESS.start);
    const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>(`${path}/proof`, "POST", { contentType: file.type, size: file.size });
    await uploadToSignedUrl(uploadUrl, file, onProgress ? (f) => onProgress(uploadPercent(f)) : undefined);
    await apiFetch(`${path}/proof`, "PUT", { key });
    onProgress?.(UPLOAD_PROGRESS.saved);
    await apiFetch(`${path}/check`, "POST", {}).catch(() => null);
    onProgress?.(100);
  }, []);

  const logout = useCallback(async () => {
    await session.signOut();
  }, [session]);

  const actions = {
    notify,
    offerToastAction,
    addToCart,
    setCartModifiers,
    addManyToCart,
    setQty,
    removeFromCart,
    removeFromCartWhere,
    clearCart,
    setUseBox,
    setCartNote,
    createOrder,
    createQueueOrder,
    setOrderPayment,
    requestCancel,
    editOrder,
    uploadProof,
    uploadChargeProof,
    refreshClaims: session.refreshClaims,
    signOut: session.signOut,
    logout,
    updateProfile: session.updateProfile,
    saveAddress: session.saveAddress,
    deleteAddress: session.deleteAddress,
    setDefaultAddress: session.setDefaultAddress,
  };

  const live: BaseValue = {
    cart,
    boxRestaurantIds,
    cartNotes,
    admin: session.admin,
    authReady: session.authReady,
    baseHydrated: cartLoaded && session.authReady && session.customerReady,
    customer: session.customer,
    toast,
    ...actions,
  };

  const [server] = useState<BaseValue>(() => ({
    cart: [],
    boxRestaurantIds: [],
    cartNotes: {},
    admin: false,
    authReady: false,
    baseHydrated: false,
    customer: null,
    toast: null,
    ...actions,
  }));

  return <BaseContext.Provider value={{ live, server }}>{children}</BaseContext.Provider>;
}

const EMPTY_PAYMENT = parsePaymentSettings({});

const noop = () => {};
const rejectAdmin = () => Promise.reject(new Error("Khusus owner."));

const ADMIN_DEFAULTS: AdminValue = {
  adminVerified: false,
  expenses: [],
  checklist: {},
  paymentRecipientNames: [],
  statsStartDate: DEFAULT_STATS_START,
  saveStatsStartDate: rejectAdmin,
  orderWindowDays: 0,
  lookupOrder: () => Promise.resolve(null),
  focusProofCheck: () => undefined,
  adminUploadProof: () => Promise.resolve(null),
  updateOrder: noop,
  getChargeProofUrl: rejectAdmin,
  recheckCharge: rejectAdmin,
  reviewCharge: rejectAdmin,
  adminUploadChargeProof: () => Promise.resolve(null),
  adminOrderAction: rejectAdmin,
  bulkOrders: rejectAdmin,
  deleteOrder: rejectAdmin,
  saveBankAccounts: rejectAdmin,
  saveWaSettings: rejectAdmin,
  uploadQris: rejectAdmin,
  removeQris: rejectAdmin,
  getProofUrl: rejectAdmin,
  recheckProof: rejectAdmin,
  reviewProof: rejectAdmin,
  savePaymentRecipients: noop,
  uploadPublicImage: rejectAdmin,
  discardImages: noop,
  saveRestaurant: noop,
  deleteRestaurant: noop,
  saveProduct: noop,
  setProductsFeeGroup: async () => {},
  clearFeeOverrides: async () => {},

  deleteProduct: noop,
  saveBatch: () => Promise.resolve(false),
  deleteBatch: () => Promise.resolve(false),
  toggleChecklist: noop,
  resetChecklist: noop,
  addExpense: noop,
  removeExpense: noop,
};

function emptyCatalog(base: BaseValue): CatalogValue {
  return {
    restaurants: [],
    products: [],
    rawProducts: [],
    batches: [],
    paymentSettings: EMPTY_PAYMENT,
    paymentSettingsReady: false,
    catalogReady: false,
    cartLines: [],
    cartTotals: EMPTY_CART_TOTALS,
    cartCount: base.cart.reduce((s, c) => s + c.qty, 0),
    addToCart: (productId, batchId, qty, modifiers) => base.addToCart(productId, batchId, qty, undefined, modifiers),
  };
}

export function useBaseStore() {
  const ctx = useContext(BaseContext);
  const mounted = useMounted();
  if (!ctx) throw new Error("useStore must be used inside StoreProvider");
  return mounted ? ctx.live : ctx.server;
}

export function useStore() {
  const base = useBaseStore();
  const catalog = useContext(CatalogContext);
  const orders = useContext(OrdersContext);
  const admin = useContext(AdminContext);
  const c = catalog ?? emptyCatalog(base);
  return {
    ...base,
    ...ADMIN_DEFAULTS,
    ...admin,
    ...c,
    orders: orders?.orders ?? [],
    ordersReady: orders?.ordersReady ?? false,
    hydrated: base.baseHydrated && (catalog ? catalog.catalogReady : true),
  };
}

function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function newId(prefix: string) {
  return `${prefix}${Date.now().toString(36)}${randomCode().toLowerCase()}`;
}
