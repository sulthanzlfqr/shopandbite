"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { BATCHES, DEMO_CUSTOMER, EXPENSES, ORDERS, PRODUCTS, RESTAURANTS } from "./mock-data";
import type { AuthUser } from "./auth";
import { COURIER_FEE } from "./format";
import type { Address, Batch, CartItem, Customer, DeliveryMethod, Expense, Order, PaymentMethod, Product, Restaurant } from "./types";

type Persisted = {
  restaurants: Restaurant[];
  products: Product[];
  batches: Batch[];
  orders: Order[];
  cart: CartItem[];
  expenses: Expense[];
  checklist: Record<string, string[]>;
  admin: boolean;
  accounts: Record<string, Customer>;
  sessionId: string | null;
};

export type CartLine = CartItem & { product: Product; batch?: Batch; restaurant?: Restaurant };

export type NewOrderInput = {
  customerName: string;
  whatsapp: string;
  delivery: DeliveryMethod;
  address?: Address;
  batchId: string;
  notes?: string;
  paymentMethod: PaymentMethod;
};

type StoreValue = Persisted & {
  hydrated: boolean;
  cartLines: CartLine[];
  cartCount: number;
  cartTotals: { subtotal: number; jastip: number };
  addToCart: (productId: string, batchId: string, qty?: number) => void;
  setQty: (productId: string, qty: number) => void;
  removeFromCart: (productId: string) => void;
  clearCart: () => void;
  createOrder: (input: NewOrderInput) => Order;
  updateOrder: (id: string, patch: Partial<Order>) => void;
  setOrderPayment: (id: string, method: PaymentMethod) => void;
  customer: Customer | null;
  signIn: (user: AuthUser) => void;
  signOut: () => void;
  updateProfile: (patch: Partial<Pick<Customer, "name" | "phone">>) => void;
  saveAddress: (address: Address) => Address;
  deleteAddress: (id: string) => void;
  setDefaultAddress: (id: string) => void;
  saveRestaurant: (restaurant: Restaurant) => void;
  deleteRestaurant: (id: string) => void;
  saveProduct: (product: Product) => void;
  deleteProduct: (id: string) => void;
  saveBatch: (batch: Batch) => void;
  deleteBatch: (id: string) => void;
  toggleChecklist: (batchId: string, key: string) => void;
  resetChecklist: (batchId: string) => void;
  addExpense: (expense: Expense) => void;
  removeExpense: (id: string) => void;
  login: () => void;
  logout: () => void;
  resetDemo: () => void;
  toast: string | null;
  notify: (message: string) => void;
};

const STORAGE_KEY = "shopandbite-prototype-v3";

const initialState: Persisted = {
  restaurants: RESTAURANTS,
  products: PRODUCTS,
  batches: BATCHES,
  orders: ORDERS,
  cart: [],
  expenses: EXPENSES,
  checklist: {},
  admin: false,
  accounts: { [DEMO_CUSTOMER.id]: DEMO_CUSTOMER },
  sessionId: null,
};

const StoreContext = createContext<StoreValue | null>(null);
const ServerContext = createContext<StoreValue | null>(null);

function derive(state: Persisted) {
  const cartLines: CartLine[] = state.cart
    .map((c) => {
      const product = state.products.find((p) => p.id === c.productId)!;
      return {
        ...c,
        product,
        batch: state.batches.find((b) => b.id === c.batchId),
        restaurant: product ? state.restaurants.find((r) => r.id === product.restaurantId) : undefined,
      };
    })
    .filter((l) => l.product);
  return {
    cartLines,
    cartTotals: {
      subtotal: cartLines.reduce((s, l) => s + l.product.price * l.qty, 0),
      jastip: cartLines.reduce((s, l) => s + l.product.jastipFee * l.qty, 0),
    },
    cartCount: cartLines.reduce((s, l) => s + l.qty, 0),
    customer: state.sessionId ? state.accounts[state.sessionId] ?? null : null,
  };
}

function randomCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < 4; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

function nowIso() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Persisted>(initialState);
  const [hydrated, setHydrated] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stateRef = useRef(state);

  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Partial<Persisted>;
        setState((s) => ({ ...s, ...saved }));
      }
    } catch {}
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {}
  }, [state, hydrated]);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 2400);
  }, []);

  const addToCart = useCallback(
    (productId: string, batchId: string, qty = 1) => {
      setState((s) => {
        const existing = s.cart.find((c) => c.productId === productId);
        const cart = existing
          ? s.cart.map((c) => (c.productId === productId ? { ...c, batchId, qty: Math.min(c.qty + qty, 20) } : c))
          : [...s.cart, { productId, batchId, qty }];
        return { ...s, cart };
      });
      const p = stateRef.current.products.find((x) => x.id === productId);
      notify(`${p?.name ?? "Produk"} masuk keranjang`);
    },
    [notify],
  );

  const setQty = useCallback((productId: string, qty: number) => {
    setState((s) => ({
      ...s,
      cart: s.cart.map((c) => (c.productId === productId ? { ...c, qty: Math.max(1, Math.min(qty, 20)) } : c)),
    }));
  }, []);

  const removeFromCart = useCallback((productId: string) => {
    setState((s) => ({ ...s, cart: s.cart.filter((c) => c.productId !== productId) }));
  }, []);

  const clearCart = useCallback(() => setState((s) => ({ ...s, cart: [] })), []);

  const derived = useMemo(() => derive(state), [state]);

  const createOrder = useCallback((input: NewOrderInput) => {
    const s = stateRef.current;
    const batch = s.batches.find((b) => b.id === input.batchId);
    const items = s.cart
      .map((c) => {
        const p = s.products.find((x) => x.id === c.productId);
        if (!p) return null;
        const r = s.restaurants.find((x) => x.id === p.restaurantId);
        return { productId: p.id, restaurantId: p.restaurantId, restaurantName: r?.name ?? "-", name: p.name, price: p.price, jastipFee: p.jastipFee, qty: c.qty };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
    const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    const jastipTotal = items.reduce((sum, i) => sum + i.jastipFee * i.qty, 0);
    const deliveryFee = input.delivery === "courier" ? COURIER_FEE : 0;
    const addr = input.delivery === "courier" ? input.address : undefined;
    const order: Order = {
      id: `SNB-${batch?.number ?? "00"}-${randomCode()}`,
      createdAt: nowIso(),
      customerId: s.sessionId ?? undefined,
      customerName: input.customerName,
      whatsapp: input.whatsapp,
      delivery: input.delivery,
      addressId: addr?.id,
      addressLabel: addr?.label,
      address: addr ? [addr.address, addr.district, addr.postalCode].filter(Boolean).join(", ") : undefined,
      city: addr ? `${addr.city}, ${addr.province}` : undefined,
      batchId: input.batchId,
      notes: input.notes,
      paymentMethod: input.paymentMethod,
      restaurantIds: Array.from(new Set(items.map((i) => i.restaurantId))),
      items,
      subtotal,
      jastipTotal,
      deliveryFee,
      total: subtotal + jastipTotal + deliveryFee,
      status: "pending-confirmation",
      paymentStatus: "unpaid",
    };
    setState((prev) => ({ ...prev, orders: [order, ...prev.orders], cart: [] }));
    return order;
  }, []);

  const updateOrder = useCallback((id: string, patch: Partial<Order>) => {
    setState((s) => ({ ...s, orders: s.orders.map((o) => (o.id === id ? { ...o, ...patch } : o)) }));
  }, []);

  const setOrderPayment = useCallback((id: string, method: PaymentMethod) => {
    setState((s) => ({ ...s, orders: s.orders.map((o) => (o.id === id ? { ...o, paymentMethod: method } : o)) }));
  }, []);

  const signIn = useCallback((user: AuthUser) => {
    setState((s) => {
      const existing = s.accounts[user.uid];
      const account: Customer = existing
        ? { ...existing, email: user.email }
        : { id: user.uid, name: user.displayName, email: user.email, photoURL: user.photoURL, addresses: [], createdAt: nowIso() };
      return { ...s, accounts: { ...s.accounts, [user.uid]: account }, sessionId: user.uid };
    });
  }, []);

  const signOut = useCallback(() => setState((s) => ({ ...s, sessionId: null })), []);

  const patchCustomer = useCallback((fn: (c: Customer) => Customer) => {
    setState((s) => {
      if (!s.sessionId || !s.accounts[s.sessionId]) return s;
      return { ...s, accounts: { ...s.accounts, [s.sessionId]: fn(s.accounts[s.sessionId]) } };
    });
  }, []);

  const updateProfile = useCallback(
    (patch: Partial<Pick<Customer, "name" | "phone">>) => patchCustomer((c) => ({ ...c, ...patch })),
    [patchCustomer],
  );

  const saveAddress = useCallback(
    (address: Address) => {
      const final = { ...address, id: address.id || newId("addr-") };
      patchCustomer((c) => {
        const exists = c.addresses.some((a) => a.id === final.id);
        let list = exists ? c.addresses.map((a) => (a.id === final.id ? final : a)) : [...c.addresses, final];
        if (list.length === 1) list = list.map((a) => ({ ...a, isDefault: true }));
        else if (final.isDefault) list = list.map((a) => ({ ...a, isDefault: a.id === final.id }));
        if (!list.some((a) => a.isDefault)) list = list.map((a, i) => ({ ...a, isDefault: i === 0 }));
        return { ...c, addresses: list };
      });
      return final;
    },
    [patchCustomer],
  );

  const deleteAddress = useCallback(
    (id: string) =>
      patchCustomer((c) => {
        const list = c.addresses.filter((a) => a.id !== id);
        if (list.length && !list.some((a) => a.isDefault)) list[0] = { ...list[0], isDefault: true };
        return { ...c, addresses: list };
      }),
    [patchCustomer],
  );

  const setDefaultAddress = useCallback(
    (id: string) => patchCustomer((c) => ({ ...c, addresses: c.addresses.map((a) => ({ ...a, isDefault: a.id === id })) })),
    [patchCustomer],
  );

  const saveRestaurant = useCallback((restaurant: Restaurant) => {
    setState((s) => {
      const exists = s.restaurants.some((r) => r.id === restaurant.id);
      return {
        ...s,
        restaurants: exists ? s.restaurants.map((r) => (r.id === restaurant.id ? restaurant : r)) : [restaurant, ...s.restaurants],
      };
    });
  }, []);

  const deleteRestaurant = useCallback((id: string) => {
    setState((s) => {
      const productIds = s.products.filter((p) => p.restaurantId === id).map((p) => p.id);
      return {
        ...s,
        restaurants: s.restaurants.filter((r) => r.id !== id),
        products: s.products.filter((p) => p.restaurantId !== id),
        cart: s.cart.filter((c) => !productIds.includes(c.productId)),
      };
    });
  }, []);

  const saveProduct = useCallback((product: Product) => {
    setState((s) => {
      const exists = s.products.some((p) => p.id === product.id);
      return {
        ...s,
        products: exists ? s.products.map((p) => (p.id === product.id ? product : p)) : [product, ...s.products],
      };
    });
  }, []);

  const deleteProduct = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      products: s.products.filter((p) => p.id !== id),
      cart: s.cart.filter((c) => c.productId !== id),
    }));
  }, []);

  const saveBatch = useCallback((batch: Batch) => {
    setState((s) => {
      const exists = s.batches.some((b) => b.id === batch.id);
      return {
        ...s,
        batches: exists ? s.batches.map((b) => (b.id === batch.id ? batch : b)) : [batch, ...s.batches],
      };
    });
  }, []);

  const deleteBatch = useCallback((id: string) => {
    setState((s) => ({
      ...s,
      batches: s.batches.filter((b) => b.id !== id),
      cart: s.cart.filter((c) => c.batchId !== id),
    }));
  }, []);

  const toggleChecklist = useCallback((batchId: string, key: string) => {
    setState((s) => {
      const list = s.checklist[batchId] ?? [];
      const next = list.includes(key) ? list.filter((k) => k !== key) : [...list, key];
      return { ...s, checklist: { ...s.checklist, [batchId]: next } };
    });
  }, []);

  const resetChecklist = useCallback((batchId: string) => {
    setState((s) => ({ ...s, checklist: { ...s.checklist, [batchId]: [] } }));
  }, []);

  const addExpense = useCallback((expense: Expense) => {
    setState((s) => ({ ...s, expenses: [...s.expenses, expense] }));
  }, []);

  const removeExpense = useCallback((id: string) => {
    setState((s) => ({ ...s, expenses: s.expenses.filter((e) => e.id !== id) }));
  }, []);

  const login = useCallback(() => setState((s) => ({ ...s, admin: true })), []);
  const logout = useCallback(() => setState((s) => ({ ...s, admin: false })), []);
  const resetDemo = useCallback(() => {
    setState({ ...initialState, admin: stateRef.current.admin, sessionId: stateRef.current.sessionId, accounts: { ...initialState.accounts, ...stateRef.current.accounts } });
    notify("Data demo dikembalikan ke awal");
  }, [notify]);

  const actions = {
    addToCart,
    setQty,
    removeFromCart,
    clearCart,
    createOrder,
    updateOrder,
    setOrderPayment,
    signIn,
    signOut,
    updateProfile,
    saveAddress,
    deleteAddress,
    setDefaultAddress,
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
    login,
    logout,
    resetDemo,
    notify,
  };

  const value: StoreValue = { ...state, ...derived, hydrated, toast, ...actions };
  const [serverValue] = useState<StoreValue>(() => ({ ...initialState, ...derive(initialState), hydrated: false, toast: null, ...actions }));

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
