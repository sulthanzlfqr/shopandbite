"use client";

import { createContext, useCallback, useContext, useMemo } from "react";
import { cartTotals as sumCart } from "./cart-check";
import { effectiveBatches, type CatalogPart } from "./catalog-data";
import { applyFees } from "./fees";
import { parsePaymentSettings } from "./payment-settings";
import { useBaseStore } from "./store";
import { CatalogContext, type CartLine, type CatalogValue } from "./store-context";
import { useMounted, useNowIso } from "./use-mounted";
import type { Batch, CartItem, Product, Restaurant } from "./types";

const RawCatalogContext = createContext<CatalogPart>({});

const EMPTY_PAYMENT = parsePaymentSettings({});
const NONE: never[] = [];

function deriveCart(cart: CartItem[], products: Product[], batches: Batch[], restaurants: Restaurant[]) {
  const productMap = new Map(products.map((p) => [p.id, p]));
  const restaurantMap = new Map(restaurants.map((r) => [r.id, r]));
  const cartLines: CartLine[] = [];
  for (const c of cart) {
    const product = productMap.get(c.productId);
    if (!product) continue;
    cartLines.push({ ...c, product, batch: batches.find((b) => b.id === c.batchId), restaurant: restaurantMap.get(product.restaurantId) });
  }
  return { cartLines, cartTotals: sumCart(cartLines), cartCount: cartLines.reduce((s, l) => s + l.qty, 0) };
}

export function useCatalogValue(raw: CatalogPart, options: { ready: boolean; effective: boolean; paymentReady?: boolean }): CatalogValue {
  const base = useBaseStore();
  const mounted = useMounted();
  const nowIso = useNowIso();
  const restaurants = raw.restaurants ?? NONE;
  const rawProducts = raw.products ?? NONE;
  const rawBatches = raw.batches ?? NONE;
  const products = useMemo(() => applyFees(rawProducts, restaurants), [rawProducts, restaurants]);
  const batches = useMemo(() => (options.effective && mounted && nowIso ? effectiveBatches(rawBatches, nowIso) : rawBatches), [options.effective, mounted, nowIso, rawBatches]);
  const hasProducts = raw.products !== undefined;
  const cart = mounted ? base.cart : NONE;
  const derived = useMemo(() => (hasProducts ? deriveCart(cart, products, batches, restaurants) : null), [hasProducts, cart, products, batches, restaurants]);
  const { addToCart: baseAdd } = base;
  const addToCart = useCallback(
    (productId: string, batchId: string, qty?: number, modifiers?: Record<string, string[]>) => baseAdd(productId, batchId, qty, products.find((p) => p.id === productId)?.name, modifiers),
    [baseAdd, products],
  );
  return {
    restaurants,
    products,
    rawProducts,
    batches,
    paymentSettings: raw.paymentSettings ?? EMPTY_PAYMENT,
    paymentSettingsReady: options.paymentReady ?? raw.paymentSettings !== undefined,
    catalogReady: options.ready,
    cartLines: derived?.cartLines ?? NONE,
    cartTotals: derived?.cartTotals ?? { subtotal: 0, jastip: 0, total: 0 },
    cartCount: derived ? derived.cartCount : cart.reduce((s, c) => s + c.qty, 0),
    addToCart,
  };
}

export function CatalogProvider({ data, children }: { data: CatalogPart; children: React.ReactNode }) {
  const parent = useContext(RawCatalogContext);
  const raw = useMemo(() => ({ ...parent, ...data }), [parent, data]);
  const value = useCatalogValue(raw, { ready: true, effective: true });
  return (
    <RawCatalogContext.Provider value={raw}>
      <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
    </RawCatalogContext.Provider>
  );
}
