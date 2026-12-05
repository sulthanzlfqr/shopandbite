export type FoodCategory = "Roti & Bakery" | "Dessert" | "Snack" | "Minuman" | "Makanan Berat" | "Viral Food";

export type StockLevel = "in-stock" | "limited" | "sold-out";

export type Restaurant = {
  id: string;
  slug: string;
  name: string;
  description: string;
  coverImage: string;
  logo: string;
  tone: string;
  category: FoodCategory;
  location: string;
  address?: string;
  hours?: string;
  instagram?: string;
  notes?: string;
  isAvailable: boolean;
  menuCategories: string[];
  featured?: boolean;
  popular?: boolean;
  createdAt: string;
  infoVerified?: boolean;
  position?: number;
};

export type Product = {
  id: string;
  restaurantId: string;
  slug: string;
  name: string;
  description: string;
  image: string;
  price: number;
  jastipFee: number;
  category: string;
  stock: StockLevel;
  isAvailable: boolean;
  batchIds: string[];
  popular?: boolean;
  isDemo?: boolean;
  unit?: string;
  position?: number;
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
  orderCount?: number;
  position?: number;
};

export type Availability = "available" | "limited" | "next" | "sold-out";

export type CartItem = {
  productId: string;
  batchId: string;
  qty: number;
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

export type OrderItem = {
  productId: string;
  restaurantId: string;
  restaurantName: string;
  name: string;
  price: number;
  jastipFee: number;
  qty: number;
};

export type OrderProof = {
  key: string;
  uploadedAt: string;
  contentType: string;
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
  restaurantIds: string[];
  notes?: string;
  items: OrderItem[];
  subtotal: number;
  jastipTotal: number;
  deliveryFee: number;
  total: number;
  paymentMethod: PaymentMethod;
  status: OrderStatus;
  paymentStatus: PaymentStatus;
  proofUploaded?: boolean;
  proof?: OrderProof | null;
  courierTracking?: string;
};

export type Expense = {
  id: string;
  label: string;
  amount: number;
  batchId?: string;
};
