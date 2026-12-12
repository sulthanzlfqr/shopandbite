import type { OpeningHours } from "./opening-hours";

export type FoodCategory = "Roti & Bakery" | "Dessert" | "Snack" | "Minuman" | "Makanan Berat" | "Viral Food";

export type StockLevel = "in-stock" | "limited" | "sold-out";

export type FeeUnit = "pcs" | "box" | "porsi" | "bundling" | "cup" | "roti" | "botol";

export type FeeRule = {
  amount: number;
  unit: FeeUnit;
  minQty?: number;
  boxMultiple?: number;
};

export type ProductFee = {
  amount: number;
  unit: FeeUnit;
};

export type FeeTier = { minQty: number; amount: number };

export type FeeGroup = {
  id: string;
  name: string;
  unit: FeeUnit;
  tiers: FeeTier[];
};

export type RestaurantTax = {
  pricesIncludeTax: boolean;
  rate: number;
};

export type TaxRounding = 1 | 100;

export type OrderTax = {
  restaurantId: string;
  taxRate: number;
  taxAmount: number;
  pricesIncludeTax: boolean;
};

export type ImageKind = "logo" | "cover" | "menu";

export type CropArea = { x: number; y: number; width: number; height: number };

export type ImageCrop = {
  originalUrl: string;
  area: CropArea;
  zoom: number;
  rotation: number;
};

export type Restaurant = {
  id: string;
  slug: string;
  name: string;
  description: string;
  coverImage: string;
  logo: string;
  coverCrop?: ImageCrop | null;
  logoCrop?: ImageCrop | null;
  tone: string;
  category: FoodCategory;
  location: string;
  address?: string;
  hours?: string;
  instagram?: string | null;
  openingHours?: OpeningHours | null;
  notes?: string;
  isAvailable: boolean;
  menuCategories: string[];
  featured?: boolean;
  popular?: boolean;
  viral?: boolean;
  createdAt: string;
  infoVerified?: boolean;
  position?: number;
  feeRule: FeeRule;
  bundleFee?: number | null;
  tax?: RestaurantTax | null;
  feeGroups?: FeeGroup[];
};

export type Product = {
  id: string;
  restaurantId: string;
  slug: string;
  name: string;
  description: string;
  image: string;
  imageCrop?: ImageCrop | null;
  price: number;
  jastipFee: number;
  feeUnit: FeeUnit;
  feeOverride?: ProductFee | null;
  feeGroupId?: string | null;
  isBundle?: boolean;
  isDrink?: boolean;
  category: string;
  foodCategory?: FoodCategory | null;
  viral?: boolean;
  stock: StockLevel;
  isAvailable: boolean;
  batchIds?: string[];
  excludedBatchIds?: string[];
  popular?: boolean;
  isDemo?: boolean;
  unit?: string;
  position?: number;
  modifiers?: ModifierGroup[];
};

export type BatchStatus = "open" | "closed" | "completed";

export type Batch = {
  id: string;
  number: number;
  name: string;
  shoppingDate: string;
  deadline: string;
  status: BatchStatus;
  capacity: number;
  restaurantIds?: string[];
  orderCount?: number;
  position?: number;
};

export type Availability = "available" | "limited" | "next" | "sold-out";

export type CartItem = {
  productId: string;
  batchId: string;
  qty: number;
  modifiers?: Record<string, string[]>;
};

export type Address = {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  address: string;
  province: string;
  city: string;
  district: string;
  postalCode: string;
  instructions?: string;
  isDefault: boolean;
};

export type Customer = {
  id: string;
  name: string;
  email: string;
  photoURL: string;
  phone?: string;
  addresses: Address[];
  createdAt: string;
};

export type OrderStatus =
  | "pending-confirmation"
  | "awaiting-payment"
  | "processing"
  | "shopping"
  | "ready-to-ship"
  | "shipping"
  | "completed"
  | "cancelled";

export type PaymentStatus = "unpaid" | "proof-submitted" | "verification" | "paid" | "rejected" | "refunded";

export type PaymentType = "qris" | "ewallet" | "bank";

export type PaymentMethod = {
  type: PaymentType;
  provider?: string;
};

export type DeliveryMethod = "courier" | "pickup";

export type RefundStatus = "pending" | "refunded";

export type AdjustmentParts = { tax?: number; fee?: number };

export type CheaperAdjustment =
  | ({ type: "cheaper"; amount: number; resolution: "refund"; note?: string; status: "pending" | "refunded"; refundedAt?: string; refundNote?: string } & AdjustmentParts)
  | ({ type: "cheaper"; amount: number; resolution: "other"; note: string; status: "settled" } & AdjustmentParts);

export type PriceAdjustment = CheaperAdjustment | ({ type: "pricier"; amount: number; chargeId: string } & AdjustmentParts);

export type ExtraChargeStatus = "unpaid" | "submitted" | "paid" | "waived";

export type ExtraChargeProof = { key: string; uploadedAt: string; contentType: string; uploadedBy: "customer" | "admin" };

export type ExtraCharge = {
  id: string;
  reason: string;
  amount: number;
  status: ExtraChargeStatus;
  productId?: string;
  createdAt: string;
  createdBy: string;
  proof?: ExtraChargeProof | null;
  uploads?: number;
  rejection?: { reason: string; at: string } | null;
  check?: { status: ProofCheckStatus; reasons: string[] } | null;
  decidedAt?: string;
  decidedBy?: string;
  note?: string;
};

export type ItemStockOut =
  | { action: "replace"; from: { productId: string; name: string; price?: number }; at: string; by: string; priceAdjustment?: PriceAdjustment | null }
  | { action: "refund"; amount: number; tax?: number; status: RefundStatus; at: string; by: string; refundedAt?: string; note?: string };

export type OrderItem = {
  productId: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  price: number;
  jastipFee: number;
  feeUnit?: FeeUnit;
  feeGroupId?: string;
  feeGroupName?: string;
  feeTierMinQty?: number;
  qty: number;
  stockOut?: ItemStockOut | null;
  fulfilledQty?: number;
  shortage?: ItemShortage | null;
  modifiers?: ChosenModifier[];
};

export type ShortageSubstitute = { productId: string; name: string; price: number; qty: number; fee?: number; priceAdjustment?: PriceAdjustment | null };

export type ShortageRefundStatus = "pending" | "refunded" | "none";

export type ItemShortage = {
  qty: number;
  resolution: "refund" | "substitute";
  refundQty: number;
  refundAmount: number;
  refundTax?: number;
  substitute?: ShortageSubstitute | null;
  status: ShortageRefundStatus;
  note?: string;
  at: string;
  by: string;
  refundedAt?: string;
  refundNote?: string;
};

export type CancelRequestStatus = "pending" | "approved" | "rejected";

export type CancelRequest = {
  reason: string;
  requestedAt: string;
  status: CancelRequestStatus;
  decidedBy?: string;
  decidedAt?: string;
  note?: string;
};

export type OrderRefund = {
  status: RefundStatus;
  amount: number;
  needsCheck?: boolean;
  note?: string;
  refundedAt?: string;
  refundedBy?: string;
};

export type BankAccount = {
  code: string;
  name: string;
  accountNumber: string;
  accountName: string;
};

export type DadakanSettings = {
  acceptDadakan: boolean;
  minLeadHours: number;
  maxDaysAhead: number;
  confirmHours: number;
};

export type PrioritasSettings = {
  acceptPrioritas: boolean;
  minLeadHours: number;
  maxDaysAhead: number;
  confirmMinutes: number;
  fee: number;
};

export type AntriPrices = {
  weekdaySmall: number;
  weekdayLarge: number;
  weekendSmall: number;
  weekendLarge: number;
};

export type AntriSettings = {
  acceptAntri: boolean;
  confirmHours: number;
  largeFrom: number;
  prices: AntriPrices;
  holidays: string[];
  rejoinMinutes: number;
  reminderTemplate: string;
  calledTemplate: string;
};

export type QueueRejoinStatus = "pending" | "approved" | "rejected";

export type QueueRejoinRequest = {
  forfeitedAt: string;
  requestedAt: string;
  status: QueueRejoinStatus;
  decidedAt?: string;
  decidedBy?: string;
};

export type PricingSettings = {
  drinkFee: number;
  taxRounding: TaxRounding;
};

export type PaymentSettings = {
  pricing: PricingSettings;
  bankAccounts: BankAccount[];
  qrisImageUrl: string | null;
  dadakan: DadakanSettings;
  prioritas: PrioritasSettings;
  antri: AntriSettings;
  autoCompleteDays: number;
  waTemplates: Record<string, string>;
  waPickupInfo: string;
};

export type CompletedBy = "customer" | "system" | "admin";

export type OrderType = "batch" | "dadakan" | "prioritas" | "antri";

export type ModifierOption = { id: string; name: string; price: number };

export type ModifierGroup = {
  id: string;
  name: string;
  required: boolean;
  multi: boolean;
  options: ModifierOption[];
  showWhen?: { groupId: string; optionId: string } | null;
};

export type ChosenModifier = { groupId: string; groupName: string; optionId: string; optionName: string; price: number };

export type QueueMenuItem = { id: string; name: string; price: number; modifiers?: ModifierGroup[] };

export type QueuePlace = {
  id: string;
  name: string;
  restaurantId?: string | null;
  address?: string;
  instagram?: string | null;
  openingHours?: OpeningHours | null;
  active: boolean;
  customerNote?: string;
  maxPeople: number;
  preOrder: { enabled: boolean; required: boolean };
  useRestaurantMenu: boolean;
  menu: QueueMenuItem[];
};

export type QueueCustomPlace = { name: string; instagram: string | null };

export type QueueStatus = "scheduled" | "queueing" | "called" | "done" | "forfeited";

export type QueuePreOrderLine = {
  itemId: string;
  name: string;
  qty: number;
  basePrice: number;
  modifiers: ChosenModifier[];
  unitPrice: number;
  lineTotal: number;
};

export type OrderQueue = {
  placeId: string;
  placeName: string;
  customPlace?: QueueCustomPlace | null;
  restaurantId?: string | null;
  queueName: string;
  whatsapp: string;
  date: string;
  arrivalTime: string;
  people: number;
  notes?: string;
  status: QueueStatus;
  statusAt?: string;
  statusBy?: string;
  weekend: boolean;
  preOrder: QueuePreOrderLine[];
  preOrderTotal: number;
  termsVersion: string;
  forfeitedAt?: string;
  reminderSentAt?: string;
  calledNotifiedAt?: string;
  rejoinRequest?: QueueRejoinRequest | null;
};

export type ConfirmationStatus = "pending" | "accepted" | "rejected";

export type OrderConfirmation = {
  status: ConfirmationStatus;
  expiresAt?: string;
  decidedAt?: string;
  note?: string;
  scheduledDate?: string;
  expired?: boolean;
};

export type OrderProof = {
  key: string;
  uploadedAt: string;
  contentType: string;
  uploadedBy?: "customer" | "admin";
  source?: string;
  addedBy?: string;
};

export type ProofCheckStatus = "match" | "mismatch" | "unreadable" | "duplicate" | "needs_review";

export type ExtractedProof = {
  isPaymentProof: boolean | null;
  amount: number | null;
  paidAt: string | null;
  recipientName: string | null;
  reference: string | null;
  app: string | null;
  confidence: number | null;
};

export type ProofCheck = {
  status: ProofCheckStatus;
  extracted: ExtractedProof | null;
  reasons: string[];
  model: string | null;
  checkedAt: string;
  imageHash: string;
  reference: string | null;
  unclear: boolean;
};

export type ProofRejection = {
  reason: string;
  at: string;
};

export type OrderAddressSnapshot = Omit<Address, "isDefault">;

export type Order = {
  id: string;
  createdAt: string;
  customerId?: string;
  customerName: string;
  whatsapp: string;
  delivery: DeliveryMethod;
  addressId?: string;
  addressLabel?: string;
  address?: string;
  city?: string;
  batchId: string;
  orderType?: OrderType;
  requestedDate?: string;
  confirmation?: OrderConfirmation | null;
  deliverBy?: string;
  priorityFee?: number;
  hoursUnknown?: boolean;
  hoursUnknownRestaurants?: string[];
  queue?: OrderQueue | null;
  queueFee?: number;
  restaurantIds: string[];
  notes?: string;
  restaurantNotes?: Record<string, string>;
  items: OrderItem[];
  boxRestaurantIds?: string[];
  subtotal: number;
  jastipTotal: number;
  taxTotal?: number;
  taxes?: OrderTax[];
  deliveryFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  proofUploaded?: boolean;
  isTest?: boolean;
  testMarkedAt?: string | null;
  proof?: OrderProof | null;
  courierTracking?: string;
  courierName?: string;
  trackingUrl?: string;
  proofUploads?: number;
  proofCheck?: ProofCheck | null;
  proofState?: "submitted" | "needs_reupload" | "verified" | "rejected" | null;
  proofPresigns?: number;
  proofRejection?: ProofRejection | null;
  verifiedBy?: string;
  verifiedAt?: string;
  termsAcceptedAt?: string;
  termsVersion?: string;
  cancelRequest?: CancelRequest | null;
  refund?: OrderRefund | null;
  printedAt?: string;
  printedBy?: string;
  voucher?: OrderVoucher | null;
  voucherDiscount?: number;
  extraCharges?: ExtraCharge[];
  handoverAt?: string;
  completedBy?: CompletedBy;
  completedAt?: string;
  waNotified?: WaNotified | null;
  stockAsks?: StockAsk[];
};

export type WaNotified = { stage: string; at: string; templateId?: string; manual?: boolean };

export type StockAsk = { productId: string; deadline: string; at: string };

export type Expense = {
  id: string;
  label: string;
  amount: number;
  batchId?: string;
  restaurantId?: string;
  source?: "shopping";
  createdAt?: string;
};

export type VoucherType = "percent" | "amount" | "free-fee";

export type Voucher = {
  code: string;
  type: VoucherType;
  value: number;
  maxDiscount: number | null;
  minSubtotal: number;
  startsAt: string;
  endsAt: string;
  quota: number | null;
  perUserLimit: number;
  firstOrderOnly: boolean;
  restaurantIds: string[];
  batchIds: string[];
  active: boolean;
  usedCount: number;
  totalDiscount: number;
};

export type OrderVoucher = {
  code: string;
  type: VoucherType;
  value: number;
  maxDiscount: number | null;
  discount: number;
  released?: boolean;
};

export type RequestStatus = "review" | "published" | "planned" | "added" | "rejected";

export type RestaurantRequest = {
  id: string;
  name: string;
  instagram: string;
  menu?: string;
  reason?: string;
  status: RequestStatus;
  voteCount: number;
  restaurantId?: string | null;
  createdBy: string;
  createdAt: string;
};

export type ReviewStatus = "pending" | "published" | "hidden";
export type ReviewSource = "order" | "invite";
export type ReviewNameStyle = "full" | "first" | "initials";
export type ReviewHideReason = "spam" | "abusive" | "personal-data" | "irrelevant" | "test-order";

export type Review = {
  id: string;
  source: ReviewSource;
  orderId?: string | null;
  uid?: string;
  displayName: string;
  rating: number;
  text: string;
  favoriteRestaurantId?: string | null;
  favoriteRestaurantName?: string | null;
  photoUrl?: string | null;
  hasPhoto?: boolean;
  status: ReviewStatus;
  hiddenReason?: ReviewHideReason | null;
  reply?: { text: string; at: string } | null;
  createdAt: string;
  publishedAt?: string | null;
};

export type ReviewInviteStatus = "active" | "used" | "expired" | "revoked";

export type ReviewInvite = {
  id: string;
  label: string;
  status: ReviewInviteStatus;
  createdAt: string;
  expiresAt: string;
  usedAt?: string | null;
  legacy: boolean;
};

export type ReviewStats = { count: number; sum: number; byRating: Record<string, number> };

export type ShoppingItemState = { bought: number; done: boolean; updatedBy?: string };

export type ShoppingReceipt = { key: string; contentType: string; uploadedAt: string };

export type ShoppingRestaurantState = { actualTotal: number | null; receipt: ShoppingReceipt | null; updatedBy?: string; updatedAt?: string };

export type ShoppingState = {
  batchId: string;
  startedAt?: string;
  startedBy?: string;
  finishedAt?: string;
  finishedBy?: string;
  items: Record<string, ShoppingItemState>;
  restaurants: Record<string, ShoppingRestaurantState>;
};
