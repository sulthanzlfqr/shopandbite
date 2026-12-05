import type { Batch, Customer, Expense, FoodCategory, Order, PaymentMethod } from "./types";
import { PRODUCTS, RESTAURANTS, pid } from "./menu-data";

export const FOOD_CATEGORIES: { name: FoodCategory; blurb: string; tone: string }[] = [
  { name: "Roti & Bakery", blurb: "Sourdough, roti manis, pastry", tone: "bg-yellow" },
  { name: "Dessert", blurb: "Bolu, cake, yang manis-manis", tone: "bg-pink" },
  { name: "Snack", blurb: "Camilan buat nemenin nugas", tone: "bg-paper" },
  { name: "Minuman", blurb: "Kopi, teh, yang seger", tone: "bg-green" },
  { name: "Makanan Berat", blurb: "Biar kenyang beneran", tone: "bg-pink-soft" },
  { name: "Viral Food", blurb: "Yang lagi rame di FYP", tone: "bg-pink-strong" },
];

export { RESTAURANTS, PRODUCTS };

export const BATCHES: Batch[] = [
  { id: "b14", number: 14, name: "Weekend Hunt", shoppingDate: "2026-12-12", deadline: "2026-12-10T21:00", status: "open", capacity: 60 },
  { id: "b15", number: 15, name: "Holiday Hunt", shoppingDate: "2026-12-22", deadline: "2026-12-19T21:00", status: "closed", capacity: 80 },
  { id: "b13", number: 13, name: "Payday Hunt", shoppingDate: "2026-11-28", deadline: "2026-11-26T21:00", status: "completed", capacity: 50 },
];

export const DEMO_CUSTOMER: Customer = {
  id: "cust-demo",
  name: "Nadia Putri",
  email: "nadia.demo@example.com",
  photoURL: "",
  phone: "6281311223344",
  createdAt: "2026-11-01",
  addresses: [
    {
      id: "addr-1",
      label: "Kos",
      recipientName: "Nadia Putri",
      phone: "6281311223344",
      address: "Jl. Contoh Raya No. 18, RT 02/RW 05",
      province: "DKI Jakarta",
      city: "Jakarta Selatan",
      district: "Kebayoran Baru",
      postalCode: "12110",
      instructions: "Titip ke penjaga kos kalau aku lagi keluar",
      isDefault: true,
    },
    {
      id: "addr-2",
      label: "Kantor",
      recipientName: "Nadia Putri",
      phone: "6281311223344",
      address: "Gedung Contoh Lt. 5, Jl. Sudirman Kav. 1",
      province: "DKI Jakarta",
      city: "Jakarta Pusat",
      district: "Tanah Abang",
      postalCode: "10220",
      isDefault: false,
    },
  ],
};

type Line = [string, number];

function buildOrder(
  id: string,
  createdAt: string,
  customerName: string,
  whatsapp: string,
  batchId: string,
  lines: Line[],
  status: Order["status"],
  paymentStatus: Order["paymentStatus"],
  delivery: Order["delivery"],
  paymentMethod: PaymentMethod,
  extra: Partial<Order> = {},
): Order {
  const items = lines.map(([productId, qty]) => {
    const p = PRODUCTS.find((x) => x.id === productId)!;
    const r = RESTAURANTS.find((x) => x.id === p.restaurantId)!;
    return { productId, restaurantId: r.id, restaurantName: r.name, name: p.name, price: p.price, jastipFee: p.jastipFee, feeUnit: p.feeUnit, qty };
  });
  const subtotal = items.reduce((s, i) => s + i.price * i.qty, 0);
  const jastipTotal = items.reduce((s, i) => s + i.jastipFee * i.qty, 0);
  const deliveryFee = delivery === "courier" ? 25000 : 0;
  return {
    id,
    createdAt,
    customerName,
    whatsapp,
    batchId,
    delivery,
    restaurantIds: Array.from(new Set(items.map((i) => i.restaurantId))),
    items,
    subtotal,
    jastipTotal,
    deliveryFee,
    total: subtotal + jastipTotal + deliveryFee,
    paymentMethod,
    status,
    paymentStatus,
    proofUploaded: paymentStatus !== "unpaid",
    ...extra,
  };
}

const QRIS: PaymentMethod = { type: "qris" };
const GOPAY: PaymentMethod = { type: "ewallet", provider: "gopay" };
const DANA: PaymentMethod = { type: "ewallet", provider: "dana" };
const BCA: PaymentMethod = { type: "bank", provider: "bca" };
const MANDIRI: PaymentMethod = { type: "bank", provider: "mandiri" };

const nadia = { customerId: "cust-demo", addressId: "addr-1", addressLabel: "Kos", address: "Jl. Contoh Raya No. 18, RT 02/RW 05, Kebayoran Baru, 12110", city: "Jakarta Selatan" };

const M = {
  cranberry: pid("r-roti-macan", "Cranberry Cheese"),
  doubleChoco: pid("r-roti-macan", "Double Choco"),
  labsFave: pid("r-roti-macan", "Lab's Fave"),
  saltHunter: pid("r-roti-macan", "Salt Bread Hunter (4)"),
  merakKeju: pid("r-roti-merak", "Roti Merak Keju"),
  merakCoklatKeju: pid("r-roti-merak", "Roti Merak Cokelat Keju"),
  krimKeju: pid("r-roti-merak", "Krim Keju"),
  kataifiRolls: pid("r-puln", "Kataifi Rolls · Personal"),
  kataifiBerry: pid("r-puln", "Kataifi Berry · Sharing"),
  boluPisangKeju: pid("r-tji-laki-9", "Bolu Pisang Keju"),
  boluPisangCoklat: pid("r-tji-laki-9", "Bolu Pisang Coklat"),
  warisanOri: pid("r-sepotong-warisan", "Kue Warisan Original"),
  telurGabus: pid("r-sepotong-warisan", "Telur Gabus Keju"),
  saltPistachio: pid("r-salt", "Saltbread Pistachio Choco"),
  saltPlain: pid("r-salt", "Saltbread Plain"),
  shokupanCheese: pid("r-salt", "Shokupan Double Cheese"),
  rochiChoco: pid("r-rochi", "Rochi Callebaut Chocolate"),
  rochiNugget: pid("r-rochi", "Rochi Spicy Mayo Nugget Kanzler"),
  boluBakarKeju: pid("r-bolu-bakar-tunggal", "Bolu Bakar Keju"),
  boluBakarMix: pid("r-bolu-bakar-tunggal", "Bolu Bakar Roombutter mix Coklat"),
  chiliOil: pid("r-tahu-priangan", "Eastern Chili Oil Hot"),
  vacBatagor: pid("r-batagor-kahuripan", "Vacuum Pack Batagor / Tahu"),
  vacSiomay: pid("r-batagor-kahuripan", "Vacuum Pack Siomay Kukus"),
  browniesOri: pid("r-brownies-tjihapit", "Brownies Original · Whole"),
  browniesKunafa: pid("r-brownies-tjihapit", "Brownies Pistachio Kunafa · Whole"),
  bolenKeju: pid("r-bolen-tjihapit", "Bolen Krim Keju"),
  bolenBeef: pid("r-bolen-tjihapit", "Bolen Smoked Beef"),
  donatGula: pid("r-subur-jaya", "Donat Gula"),
  donatVla: pid("r-subur-jaya", "Donat Vla Coklat"),
};

export const ORDERS: Order[] = [
  buildOrder("SNB-14-K7QD", "2026-12-05T10:12", "Nadia Putri", "6281311223344", "b14", [[M.cranberry, 2], [M.boluPisangKeju, 1]], "pending-confirmation", "unpaid", "courier", QRIS, { ...nadia, notes: "Kalau cranberry habis, ganti double choco ya kak" }),
  buildOrder("SNB-14-M2XA", "2026-12-05T08:40", "Raka Pratama", "6285711002233", "b14", [[M.vacBatagor, 2], [M.vacSiomay, 1], [M.chiliOil, 1]], "awaiting-payment", "proof-submitted", "courier", GOPAY, { address: "Perum Contoh Asri Blok C2", city: "Bekasi" }),
  buildOrder("SNB-14-P9LT", "2026-12-04T19:05", "Salsa Amelia", "6281977001122", "b14", [[M.doubleChoco, 2], [M.kataifiRolls, 1]], "processing", "paid", "courier", BCA, { address: "Jl. Contoh Pemuda No. 77", city: "Semarang" }),
  buildOrder("SNB-14-B4RE", "2026-12-04T16:22", "Dimas Aditya", "6281288776655", "b14", [[M.boluPisangCoklat, 1], [M.merakKeju, 3], [M.krimKeju, 2]], "processing", "paid", "pickup", QRIS, { notes: "Pickup hari Minggu sore" }),
  buildOrder("SNB-14-H6WN", "2026-12-04T11:47", "Aulia Rahma", "6287812349876", "b14", [[M.warisanOri, 1], [M.telurGabus, 2]], "awaiting-payment", "verification", "courier", DANA, { address: "Apartemen Contoh Tower 9", city: "Jakarta Selatan" }),
  buildOrder("SNB-14-T1ZC", "2026-12-03T21:30", "Bagas Firmansyah", "6281355512345", "b14", [[M.saltPistachio, 4], [M.saltPlain, 6], [M.shokupanCheese, 1]], "processing", "paid", "courier", MANDIRI, { address: "Jl. Contoh Boulevard No. 4", city: "Malang" }),
  buildOrder("SNB-14-F8UJ", "2026-12-03T14:02", "Kirana Larasati", "6282133445566", "b14", [[M.browniesKunafa, 1]], "awaiting-payment", "rejected", "courier", BCA, { address: "Jl. Contoh No. 21", city: "Yogyakarta", notes: "Bukti transfer pertama buram, akan kirim ulang" }),
  buildOrder("SNB-14-V3GS", "2026-12-03T09:15", "Nadia Putri", "6281311223344", "b14", [[M.rochiChoco, 3], [M.rochiNugget, 2], [M.bolenKeju, 1]], "shopping", "paid", "courier", GOPAY, { ...nadia }),
  buildOrder("SNB-14-Q5YB", "2026-12-02T20:44", "Intan Maharani", "6285299887766", "b14", [[M.boluBakarMix, 1]], "cancelled", "refunded", "courier", QRIS, { address: "Jl. Contoh Ahmad Yani 112", city: "Surabaya", notes: "Cancel karena salah alamat, dana dikembalikan" }),
  buildOrder("SNB-14-E2NP", "2026-12-02T13:10", "Yoga Saputra", "6281388990011", "b14", [[M.donatGula, 6], [M.donatVla, 4], [M.boluBakarKeju, 1]], "processing", "paid", "pickup", DANA),
  buildOrder("SNB-13-A9KD", "2026-11-25T18:30", "Nadia Putri", "6281311223344", "b13", [[M.labsFave, 1], [M.merakCoklatKeju, 2]], "completed", "paid", "courier", QRIS, { ...nadia, courierTracking: "JNE-0091283XX" }),
  buildOrder("SNB-13-L4MC", "2026-11-25T10:05", "Rizky Maulana", "6281322113322", "b13", [[M.browniesOri, 1], [M.kataifiBerry, 1]], "completed", "paid", "courier", BCA, { address: "Jl. Contoh Cempaka 8", city: "Jakarta Pusat", courierTracking: "SCP-77812XX" }),
  buildOrder("SNB-13-S7PR", "2026-11-24T16:50", "Maya Anggraini", "6285611220099", "b13", [[M.bolenBeef, 2], [M.saltHunter, 1]], "shipping", "paid", "courier", GOPAY, { address: "Jl. Contoh Sudirman 45", city: "Tangerang", courierTracking: "JNT-55120XX" }),
  buildOrder("SNB-13-D3HU", "2026-11-24T09:12", "Arief Hidayat", "6281399881100", "b13", [[M.boluPisangKeju, 1], [M.vacBatagor, 1]], "completed", "paid", "pickup", MANDIRI),
];

export const EXPENSES: Expense[] = [
  { id: "e1", label: "Bensin & parkir hunting", amount: 60000, batchId: "b14" },
  { id: "e2", label: "Packaging, bubble wrap, ice gel", amount: 85000, batchId: "b14" },
  { id: "e3", label: "Ojek antar ke agen courier", amount: 40000, batchId: "b14" },
  { id: "e4", label: "Bensin & parkir hunting", amount: 55000, batchId: "b13" },
  { id: "e5", label: "Packaging batch 13", amount: 70000, batchId: "b13" },
];

export const REVENUE_WEEKS = [
  { label: "W40", value: 1850000 },
  { label: "W41", value: 2240000 },
  { label: "W42", value: 1960000 },
  { label: "W43", value: 2810000 },
  { label: "W44", value: 3120000 },
  { label: "W45", value: 2680000 },
  { label: "W46", value: 3540000 },
  { label: "W47", value: 3960000 },
];
