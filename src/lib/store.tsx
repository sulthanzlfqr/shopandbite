"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { arrayRemove, arrayUnion, collection, deleteDoc, doc, getDocs, query, serverTimestamp, setDoc, where, writeBatch } from "firebase/firestore";
import { apiFetch, errorMessage, uploadToSignedUrl } from "./api";
import { useAdminData } from "./data/admin-data";
import { nextPosition, useCatalog } from "./data/catalog";
import { firestoreErrorMessage } from "./data/convert";
import { useOrders } from "./data/orders";
import { useSession } from "./data/session";
import { applyFees, resolveFee } from "./fees";
import { putWithProgress } from "./image-canvas";
import { productImageUrls, restaurantImageUrls } from "./image-crop";
import { cartTotals as sumCart } from "./cart-check";
import { usePaymentSettings } from "./data/payment-settings";
import { TERMS_VERSION } from "./terms";
import { firestore } from "./firebase/client";
import type { Address, BankAccount, Batch, CartItem, Customer, DeliveryMethod, Expense, ImageKind, Order, PaymentMethod, PaymentSettings, Product, Restaurant } from "./types";

export type CartLine = CartItem & { product: Product; batch?: Batch; restaurant?: Restaurant };

export type NewOrderInput = {
  customerName: string;
  whatsapp: string;
  delivery: DeliveryMethod;
  address?: Address;
  batchId: string;
  notes?: string;
  paymentMethod: PaymentMethod;
  termsAccepted: boolean;
  voucherCode?: string;
};

export type AdminOrderAction =
  | { action: "approve-cancel"; note?: string }
  | { action: "reject-cancel"; note: string }
  | { action: "mark-refunded"; note?: string; refundedAt?: string }
  | { action: "replace-item"; productId: string; replacementId: string }
  | { action: "refund-item"; productId: string }
  | { action: "mark-item-refunded"; productId: string; note?: string; refundedAt?: string };

type StoreValue = {
  restaurants: Restaurant[];
  products: Product[];
  batches: Batch[];
  orders: Order[];
  cart: CartItem[];
  expenses: Expense[];
  checklist: Record<string, string[]>;
  admin: boolean;
  hydrated: boolean;
  authReady: boolean;
  catalogReady: boolean;
  ordersReady: boolean;
  cartLines: CartLine[];
  cartCount: number;
  cartTotals: { subtotal: number; jastip: number; total: number };
  boxRestaurantIds: string[];
  setUseBox: (restaurantId: string, on: boolean) => void;
  addToCart: (productId: string, batchId: string, qty?: number) => void;
  addManyToCart: (lines: { productId: string; qty: number }[], batchId: string) => void;
  setQty: (productId: string, qty: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  createOrder: (input: NewOrderInput) => Promise<string>;
  updateOrder: (id: string, patch: Partial<Order>) => void;
  setOrderPayment: (id: string, method: PaymentMethod) => Promise<void>;
  requestCancel: (id: string, reason: string) => Promise<void>;
  editOrder: (id: string, patch: { notes?: string; addressId?: string }) => Promise<void>;
  adminOrderAction: (id: string, action: AdminOrderAction) => Promise<void>;
  paymentSettings: PaymentSettings;
  paymentSettingsReady: boolean;
  saveBankAccounts: (accounts: BankAccount[]) => Promise<void>;
  uploadQris: (file: File) => Promise<void>;
  removeQris: () => Promise<void>;
  uploadProof: (id: string, file: File) => Promise<void>;
  getProofUrl: (id: string) => Promise<string>;
  recheckProof: (id: string) => Promise<string>;
  reviewProof: (id: string, action: "approve" | "reject", reason?: string) => Promise<void>;
  paymentRecipientNames: string[];
  savePaymentRecipients: (names: string[]) => void;
  uploadPublicImage: (kind: ImageKind, variant: "crop" | "original", blob: Blob, onProgress?: (loaded: number) => void) => Promise<string>;
  discardImages: (urls: string[]) => void;
  customer: Customer | null;
  refreshClaims: () => Promise<boolean>;
  signOut: () => Promise<void>;
  updateProfile: (patch: Partial<Pick<Customer, "name" | "phone">>) => void;
  saveAddress: (address: Address) => Address;
  deleteAddress: (id: string) => void;
  setDefaultAddress: (id: string) => void;
  saveRestaurant: (restaurant: Restaurant, discard?: string[]) => void;
  deleteRestaurant: (id: string) => void;
  saveProduct: (product: Product, discard?: string[]) => void;
  deleteProduct: (id: string) => void;
  saveBatch: (batch: Batch) => void;
  deleteBatch: (id: string) => void;
  toggleChecklist: (batchId: string, key: string) => void;
  resetChecklist: (batchId: string) => void;
  addExpense: (expense: Expense) => void;
  removeExpense: (id: string) => void;
  logout: () => Promise<void>;
  toast: string | null;
  notify: (message: string) => void;
};

const CART_KEY = "shopandbite-cart-v1";
const BOX_KEY = "shopandbite-box-v1";
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

const StoreContext = createContext<StoreValue | null>(null);
const ServerContext = createContext<StoreValue | null>(null);

function deriveCart(cart: CartItem[], products: Product[], batches: Batch[], restaurants: Restaurant[]) {
  const cartLines: CartLine[] = cart
    .map((c) => {
      const product = products.find((p) => p.id === c.productId)!;
      return {
        ...c,
        product,
        batch: batches.find((b) => b.id === c.batchId),
        restaurant: product ? restaurants.find((r) => r.id === product.restaurantId) : undefined,
      };
    })
    .filter((l) => l.product);
  return {
    cartLines,
    cartTotals: sumCart(cartLines),
    cartCount: cartLines.reduce((s, l) => s + l.qty, 0),
  };
}

function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartLoaded, setCartLoaded] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [paymentOverlay, setPaymentOverlay] = useState<Record<string, PaymentMethod>>({});
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
  }, []);

  const session = useSession(notify);
  const catalog = useCatalog(notify);
  const uid = session.user?.uid ?? null;
  const { orders: rawOrders, ordersReady } = useOrders(uid, session.admin, session.authReady, notify);
  const adminData = useAdminData(session.admin, notify);
  const { paymentSettings, paymentSettingsReady } = usePaymentSettings();

  const orders = useMemo(
    () => (Object.keys(paymentOverlay).length ? rawOrders.map((o) => (paymentOverlay[o.id] ? { ...o, paymentMethod: paymentOverlay[o.id] } : o)) : rawOrders),
    [rawOrders, paymentOverlay],
  );

  const products = useMemo(() => applyFees(catalog.products, catalog.restaurants), [catalog.products, catalog.restaurants]);
  const [boxRestaurantIds, setBoxRestaurantIds] = useState<string[]>([]);

  const stateRef = useRef({ cart, products, rawProducts: catalog.products, restaurants: catalog.restaurants, batches: catalog.batches, orders, boxRestaurantIds });
  useEffect(() => {
    stateRef.current = { cart, products, rawProducts: catalog.products, restaurants: catalog.restaurants, batches: catalog.batches, orders, boxRestaurantIds };
  }, [cart, products, catalog.products, catalog.restaurants, catalog.batches, orders, boxRestaurantIds]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(CART_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as unknown;
        if (Array.isArray(saved)) setCart(saved.filter((c) => c && typeof c.productId === "string" && typeof c.batchId === "string" && typeof c.qty === "number"));
      }
      const rawBox = localStorage.getItem(BOX_KEY);
      if (rawBox) {
        const saved = JSON.parse(rawBox) as unknown;
        if (Array.isArray(saved)) setBoxRestaurantIds(saved.filter((id): id is string => typeof id === "string"));
      }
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

  const fail = useCallback((fallback: string) => (err: unknown) => notify(firestoreErrorMessage(err, fallback)), [notify]);

  const addToCart = useCallback(
    (productId: string, batchId: string, qty = 1) => {
      setCart((list) => {
        const existing = list.find((c) => c.productId === productId);
        return existing
          ? list.map((c) => (c.productId === productId ? { ...c, batchId, qty: Math.min(c.qty + qty, 20) } : c))
          : [...list, { productId, batchId, qty }];
      });
      const p = stateRef.current.products.find((x) => x.id === productId);
      notify(`${p?.name ?? "Produk"} masuk keranjang`);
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
            ? next.map((c) => (c.productId === line.productId ? { ...c, batchId, qty: Math.min(c.qty + line.qty, 20) } : c))
            : [...next, { productId: line.productId, batchId, qty: Math.min(line.qty, 20) }];
        }
        return next;
      });
      notify(`${lines.length} menu masuk keranjang`);
    },
    [notify],
  );

  const setQty = useCallback((productId: string, qty: number) => {
    setCart((list) => list.map((c) => (c.productId === productId ? { ...c, qty: Math.max(1, Math.min(qty, 20)) } : c)));
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setCart((list) => list.filter((c) => c.productId !== productId));
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
    setBoxRestaurantIds([]);
  }, []);

  const setUseBox = useCallback((restaurantId: string, on: boolean) => {
    setBoxRestaurantIds((list) => (on ? Array.from(new Set([...list, restaurantId])) : list.filter((id) => id !== restaurantId)));
  }, []);

  const createOrder = useCallback(async (input: NewOrderInput) => {
    const { cart: current, products: catalogProducts, boxRestaurantIds: boxIds } = stateRef.current;
    const items = current.map((c) => ({ productId: c.productId, qty: c.qty }));
    const cartRestaurantIds = new Set(current.map((c) => catalogProducts.find((p) => p.id === c.productId)?.restaurantId));
    const boxes = boxIds.filter((id) => cartRestaurantIds.has(id));
    const { id } = await apiFetch<{ id: string }>("/api/orders", "POST", {
      customerName: input.customerName,
      whatsapp: input.whatsapp,
      delivery: input.delivery,
      addressId: input.delivery === "courier" ? input.address?.id : undefined,
      batchId: input.batchId,
      notes: input.notes,
      paymentMethod: input.paymentMethod,
      termsAccepted: input.termsAccepted,
      termsVersion: TERMS_VERSION,
      items,
      boxRestaurantIds: boxes,
      voucherCode: input.voucherCode || undefined,
    });
    setCart([]);
    setBoxRestaurantIds([]);
    return id;
  }, []);

  const updateOrder = useCallback(
    (id: string, patch: Partial<Order>) => {
      const body: Record<string, unknown> = { action: "update" };
      if (patch.status) body.status = patch.status;
      if (patch.paymentStatus) body.paymentStatus = patch.paymentStatus;
      if ("proofUploaded" in patch) body.proofUploaded = !!patch.proofUploaded;
      if ("courierTracking" in patch) body.courierTracking = patch.courierTracking || null;
      apiFetch(`/api/admin/orders/${encodeURIComponent(id)}`, "POST", body).catch((err) => notify(errorMessage(err, "Gagal memperbarui order")));
    },
    [notify],
  );

  const setOrderPayment = useCallback(
    async (id: string, method: PaymentMethod) => {
      setPaymentOverlay((o) => ({ ...o, [id]: method }));
      try {
        await apiFetch(`/api/orders/${encodeURIComponent(id)}/payment`, "PATCH", { paymentMethod: method });
      } catch (err) {
        notify(errorMessage(err, "Gagal mengganti metode pembayaran"));
      } finally {
        setPaymentOverlay(({ [id]: _drop, ...rest }) => {
          void _drop;
          return rest;
        });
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

  const adminOrderAction = useCallback(async (id: string, action: AdminOrderAction) => {
    await apiFetch(`/api/admin/orders/${encodeURIComponent(id)}`, "POST", action);
  }, []);

  const saveBankAccounts = useCallback(async (accounts: BankAccount[]) => {
    await apiFetch("/api/admin/payment-settings", "PATCH", { bankAccounts: accounts });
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

  const uploadProof = useCallback(async (id: string, file: File) => {
    if (!IMAGE_TYPES.includes(file.type)) throw new Error("Format file harus JPG, PNG, atau WEBP.");
    if (file.size > 5 * 1024 * 1024) throw new Error("Ukuran file maksimal 5 MB.");
    const path = `/api/orders/${encodeURIComponent(id)}/proof`;
    const { uploadUrl, key } = await apiFetch<{ uploadUrl: string; key: string }>(path, "POST", { contentType: file.type, size: file.size });
    await uploadToSignedUrl(uploadUrl, file);
    await apiFetch(path, "PUT", { key });
    await apiFetch(`${path}/check`, "POST", {}).catch(() => null);
  }, []);

  const recheckProof = useCallback(async (id: string) => {
    const { status } = await apiFetch<{ status: string }>(`/api/orders/${encodeURIComponent(id)}/proof/check`, "POST", {});
    return status;
  }, []);

  const reviewProof = useCallback(async (id: string, action: "approve" | "reject", reason?: string) => {
    await apiFetch(`/api/orders/${encodeURIComponent(id)}/proof/review`, "POST", { action, reason });
  }, []);

  const savePaymentRecipients = useCallback(
    (names: string[]) => {
      setDoc(doc(firestore(), "settings", "payment"), { paymentRecipientNames: names, updatedAt: serverTimestamp() }, { merge: true }).catch(fail("Gagal menyimpan nama penerima"));
    },
    [fail],
  );

  const getProofUrl = useCallback(async (id: string) => {
    const { url } = await apiFetch<{ url: string }>(`/api/orders/${encodeURIComponent(id)}/proof-url`, "GET");
    return url;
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
      const data = { ...restaurant, position: exists ? restaurant.position : nextPosition(list) };
      const db = firestore();
      const stale = stateRef.current.rawProducts
        .filter((p) => p.restaurantId === restaurant.id)
        .map((p) => ({ p, fee: resolveFee(p, restaurant) }))
        .filter(({ p, fee }) => p.jastipFee !== fee.amount || p.feeUnit !== fee.unit);
      (async () => {
        await setDoc(doc(db, "restaurants", restaurant.id), data);
        for (let i = 0; i < stale.length; i += 400) {
          const batch = writeBatch(db);
          stale.slice(i, i + 400).forEach(({ p, fee }) => batch.update(doc(db, "products", p.id), { jastipFee: fee.amount, feeUnit: fee.unit }));
          await batch.commit();
        }
        if (discard.length) discardImages(discard);
      })().catch(fail("Gagal menyimpan resto"));
    },
    [fail, discardImages],
  );

  const deleteRestaurant = useCallback(
    (id: string) => {
      const db = firestore();
      const owned = stateRef.current.products.filter((p) => p.restaurantId === id);
      const productIds = owned.map((p) => p.id);
      const restaurant = stateRef.current.restaurants.find((r) => r.id === id);
      const images = [...(restaurant ? restaurantImageUrls(restaurant) : []), ...owned.flatMap(productImageUrls)];
      setCart((list) => list.filter((c) => !productIds.includes(c.productId)));
      (async () => {
        const snap = await getDocs(query(collection(db, "products"), where("restaurantId", "==", id)));
        const refs = [doc(db, "restaurants", id), ...snap.docs.map((d) => d.ref)];
        for (let i = 0; i < refs.length; i += 400) {
          const batch = writeBatch(db);
          refs.slice(i, i + 400).forEach((ref) => batch.delete(ref));
          await batch.commit();
        }
        if (images.length) discardImages(images);
      })().catch(fail("Gagal menghapus resto"));
    },
    [fail, discardImages],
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
        jastipFee: fee.amount,
        feeUnit: fee.unit,
        position: exists ? product.position : nextPosition(list),
      };
      setDoc(doc(firestore(), "products", product.id), data)
        .then(() => {
          if (discard.length) discardImages(discard);
        })
        .catch(fail("Gagal menyimpan menu"));
    },
    [fail, discardImages],
  );

  const deleteProduct = useCallback(
    (id: string) => {
      const product = stateRef.current.products.find((p) => p.id === id);
      setCart((list) => list.filter((c) => c.productId !== id));
      deleteDoc(doc(firestore(), "products", id))
        .then(() => {
          if (product) discardImages(productImageUrls(product));
        })
        .catch(fail("Gagal menghapus menu"));
    },
    [fail, discardImages],
  );

  const saveBatch = useCallback(
    (batch: Batch) => {
      const list = stateRef.current.batches;
      const exists = list.some((b) => b.id === batch.id);
      const { orderCount: _count, ...rest } = batch;
      void _count;
      const data = { ...rest, position: exists ? batch.position : nextPosition(list) };
      setDoc(doc(firestore(), "batches", batch.id), data, { merge: true }).catch(fail("Gagal menyimpan batch"));
    },
    [fail],
  );

  const deleteBatch = useCallback(
    (id: string) => {
      setCart((list) => list.filter((c) => c.batchId !== id));
      deleteDoc(doc(firestore(), "batches", id)).catch(fail("Gagal menghapus batch"));
    },
    [fail],
  );

  const toggleChecklist = useCallback(
    (batchId: string, key: string) => {
      const done = (adminData.checklist[batchId] ?? []).includes(key);
      setDoc(doc(firestore(), "settings", "checklist"), { [batchId]: done ? arrayRemove(key) : arrayUnion(key) }, { merge: true }).catch(fail("Gagal menyimpan ceklis"));
    },
    [adminData.checklist, fail],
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

  const logout = useCallback(async () => {
    await session.signOut();
  }, [session]);

  const derived = useMemo(() => deriveCart(cart, products, catalog.batches, catalog.restaurants), [cart, products, catalog.batches, catalog.restaurants]);

  const actions = {
    addToCart,
    addManyToCart,
    setQty,
    removeFromCart,
    clearCart,
    setUseBox,
    createOrder,
    updateOrder,
    setOrderPayment,
    requestCancel,
    editOrder,
    adminOrderAction,
    saveBankAccounts,
    uploadQris,
    removeQris,
    uploadProof,
    getProofUrl,
    recheckProof,
    reviewProof,
    savePaymentRecipients,
    uploadPublicImage,
    discardImages,
    refreshClaims: session.refreshClaims,
    signOut: session.signOut,
    updateProfile: session.updateProfile,
    saveAddress: session.saveAddress,
    deleteAddress: session.deleteAddress,
    setDefaultAddress: session.setDefaultAddress,
    saveRestaurant,
    deleteRestaurant,
    saveProduct,
    deleteProduct,
    saveBatch,
    deleteBatch,
    toggleChecklist,
    resetChecklist,
    addExpense,
    removeExpense,
    logout,
    notify,
  };

  const hydrated = cartLoaded && session.authReady && session.customerReady && catalog.catalogReady;

  const value: StoreValue = {
    restaurants: catalog.restaurants,
    products,
    boxRestaurantIds,
    batches: catalog.batches,
    orders,
    cart,
    expenses: adminData.expenses,
    checklist: adminData.checklist,
    paymentRecipientNames: adminData.paymentRecipientNames,
    paymentSettings,
    paymentSettingsReady,
    admin: session.admin,
    customer: session.customer,
    hydrated,
    authReady: session.authReady,
    catalogReady: catalog.catalogReady,
    ordersReady,
    ...derived,
    toast,
    ...actions,
  };

  const [serverValue] = useState<StoreValue>(() => ({
    restaurants: [],
    products: [],
    boxRestaurantIds: [],
    batches: [],
    orders: [],
    cart: [],
    expenses: [],
    checklist: {},
    paymentRecipientNames: [],
    paymentSettings,
    paymentSettingsReady: false,
    admin: false,
    customer: null,
    hydrated: false,
    authReady: false,
    catalogReady: false,
    ordersReady: false,
    ...deriveCart([], [], [], []),
    toast: null,
    ...actions,
  }));

  return <StoreContext.Provider value={value}><ServerContext.Provider value={serverValue}>{children}</ServerContext.Provider></StoreContext.Provider>;
}

const noopSubscribe = () => () => {};

export function useStore() {
  const ctx = useContext(StoreContext);
  const server = useContext(ServerContext);
  const mounted = useSyncExternalStore(noopSubscribe, () => true, () => false);
  if (!ctx || !server) throw new Error("useStore must be used inside StoreProvider");
  return mounted ? ctx : server;
}

export function newId(prefix: string) {
  return `${prefix}${Date.now().toString(36)}${randomCode().toLowerCase()}`;
}

