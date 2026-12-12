"use client";

import { createContext } from "react";
import type { CartTotals } from "./cart-check";
import type { WaTemplateId } from "./wa-templates";
import type { Address, BankAccount, Batch, CartItem, Customer, DeliveryMethod, Expense, ImageKind, Order, PaymentMethod, PaymentSettings, Product, Restaurant, OrderType, QueueStatus } from "./types";

export type CartLine = CartItem & { product: Product; batch?: Batch; restaurant?: Restaurant };

export type NewOrderInput = {
  customerName: string;
  whatsapp: string;
  delivery: DeliveryMethod;
  address?: Address;
  orderType: OrderType;
  batchId: string;
  requestedDate?: string;
  deliverBy?: string;
  notes?: string;
  paymentMethod: PaymentMethod;
  termsAccepted: boolean;
  voucherCode?: string;
};

export type AdminOrderAction =
  | { action: "approve-cancel"; note?: string }
  | { action: "reject-cancel"; note: string }
  | { action: "mark-refunded"; note?: string; refundedAt?: string }
  | { action: "replace-item"; productId: string; replacementId: string; resolution?: "refund" | "other"; note?: string }
  | { action: "waive-extra-charge"; chargeId: string; note: string }
  | { action: "refund-item"; productId: string }
  | { action: "mark-item-refunded"; productId: string; note?: string; refundedAt?: string }
  | { action: "reset-proof-uploads" }
  | { action: "accept-dadakan"; scheduledDate?: string; deliverBy?: string }
  | { action: "reject-dadakan"; note: string }
  | { action: "queue-status"; queueStatus: QueueStatus }
  | { action: "queue-notify"; kind: "reminder" | "called" }
  | { action: "rejoin-decision"; approve: boolean }
  | { action: "wa-log"; templateId: WaTemplateId; stockAsk?: { productId: string; deadline: string } }
  | { action: "wa-manual" }
  | { action: "mark-test"; isTest: boolean };

export type BulkOrderAction = "mark-test" | "unmark-test" | "delete" | "delete-all-test";

export type BulkOrderResult = { id: string; ok: boolean; error?: string; filesRemoved?: number; fileErrors?: number };

export type ToastAction = { label: string; run: () => void };

export type ToastState = { message: string; action?: ToastAction };

export type NewQueueOrderInput = {
  placeId: string;
  customPlace?: { name: string; instagram: string };
  queueName: string;
  whatsapp: string;
  date: string;
  arrivalTime: string;
  people: number;
  notes?: string;
  preOrder: { itemId: string; qty: number; modifiers: Record<string, string[]> }[];
  paymentMethod: PaymentMethod;
};

export type BaseValue = {
  cart: CartItem[];
  boxRestaurantIds: string[];
  cartNotes: Record<string, string>;
  admin: boolean;
  authReady: boolean;
  baseHydrated: boolean;
  customer: Customer | null;
  toast: ToastState | null;
  notify: (message: string, action?: ToastAction) => void;
  offerToastAction: (action: ToastAction) => void;
  addToCart: (productId: string, batchId: string, qty?: number, name?: string, modifiers?: Record<string, string[]>) => void;
  setCartModifiers: (productId: string, modifiers: Record<string, string[]>) => void;
  addManyToCart: (lines: { productId: string; qty: number }[], batchId: string) => void;
  setQty: (productId: string, qty: number) => void;
  removeFromCart: (productId: string) => void;
  removeFromCartWhere: (match: (item: CartItem) => boolean) => void;
  clearCart: () => void;
  setUseBox: (restaurantId: string, on: boolean) => void;
  setCartNote: (restaurantId: string, text: string) => void;
  createOrder: (input: NewOrderInput) => Promise<string>;
  createQueueOrder: (input: NewQueueOrderInput) => Promise<string>;
  setOrderPayment: (id: string, method: PaymentMethod) => Promise<void>;
  requestCancel: (id: string, reason: string) => Promise<void>;
  editOrder: (id: string, patch: { notes?: string; addressId?: string }) => Promise<void>;
  uploadProof: (id: string, file: File, onProgress?: (percent: number) => void) => Promise<void>;
  uploadChargeProof: (id: string, chargeId: string, file: File, onProgress?: (percent: number) => void) => Promise<void>;
  refreshClaims: () => Promise<boolean>;
  signOut: () => Promise<void>;
  logout: () => Promise<void>;
  updateProfile: (patch: Partial<Pick<Customer, "name" | "phone">>) => void;
  saveAddress: (address: Address) => Address;
  deleteAddress: (id: string) => void;
  setDefaultAddress: (id: string) => void;
};

export type CatalogValue = {
  restaurants: Restaurant[];
  products: Product[];
  rawProducts: Product[];
  batches: Batch[];
  paymentSettings: PaymentSettings;
  paymentSettingsReady: boolean;
  catalogReady: boolean;
  cartLines: CartLine[];
  cartTotals: CartTotals;
  cartCount: number;
  addToCart: (productId: string, batchId: string, qty?: number, modifiers?: Record<string, string[]>) => void;
};

export type OrdersValue = {
  orders: Order[];
  ordersReady: boolean;
};

export type AdminValue = {
  adminVerified: boolean;
  expenses: Expense[];
  checklist: Record<string, string[]>;
  paymentRecipientNames: string[];
  statsStartDate: string;
  saveStatsStartDate: (date: string) => Promise<void>;
  orderWindowDays: number;
  lookupOrder: (id: string) => Promise<Order | null>;
  focusProofCheck: (id: string | null) => void;
  updateOrder: (id: string, patch: Partial<Order>, options?: { confirmOutstanding?: boolean }) => void;
  getChargeProofUrl: (id: string, chargeId: string) => Promise<string>;
  recheckCharge: (id: string, chargeId: string) => Promise<string>;
  reviewCharge: (id: string, chargeId: string, action: "approve" | "reject", reason?: string) => Promise<void>;
  adminUploadChargeProof: (id: string, chargeId: string, file: File) => Promise<string | null>;
  adminOrderAction: (id: string, action: AdminOrderAction) => Promise<void>;
  bulkOrders: (action: BulkOrderAction, ids: string[], confirm?: string) => Promise<BulkOrderResult[]>;
  deleteOrder: (id: string, confirm: string) => Promise<void>;
  saveBankAccounts: (accounts: BankAccount[]) => Promise<void>;
  saveWaSettings: (input: { waTemplates?: Record<string, string>; waPickupInfo?: string }) => Promise<void>;
  uploadQris: (file: File) => Promise<void>;
  removeQris: () => Promise<void>;
  getProofUrl: (id: string) => Promise<string>;
  adminUploadProof: (id: string, file: File) => Promise<string | null>;
  recheckProof: (id: string) => Promise<string>;
  reviewProof: (id: string, action: "approve" | "reject", reason?: string) => Promise<void>;
  savePaymentRecipients: (names: string[]) => void;
  uploadPublicImage: (kind: ImageKind, variant: "crop" | "original", blob: Blob, onProgress?: (loaded: number) => void) => Promise<string>;
  discardImages: (urls: string[]) => void;
  saveRestaurant: (restaurant: Restaurant, discard?: string[]) => void;
  deleteRestaurant: (id: string) => void;
  saveProduct: (product: Product, discard?: string[]) => void;
  setProductsFeeGroup: (ids: string[], feeGroupId: string | null) => Promise<void>;
  clearFeeOverrides: (ids: string[]) => Promise<void>;

  deleteProduct: (id: string) => void;
  saveBatch: (batch: Batch) => Promise<boolean>;
  deleteBatch: (id: string) => Promise<boolean>;
  toggleChecklist: (batchId: string, key: string) => void;
  resetChecklist: (batchId: string) => void;
  addExpense: (expense: Expense) => void;
  removeExpense: (id: string) => void;
};

export const BaseContext = createContext<{ live: BaseValue; server: BaseValue } | null>(null);
export const CatalogContext = createContext<CatalogValue | null>(null);
export const OrdersContext = createContext<OrdersValue | null>(null);
export const AdminContext = createContext<AdminValue | null>(null);
