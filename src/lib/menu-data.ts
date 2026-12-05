import { resolveFee } from "./fees";
import type { Product, Restaurant } from "./types";

const R = (r: Omit<Restaurant, "logo" | "coverImage" | "isAvailable" | "infoVerified"> & Partial<Restaurant>): Restaurant => ({
  logo: "",
  coverImage: "",
  isAvailable: true,
  infoVerified: true,
  ...r,
});

export const RESTAURANTS: Restaurant[] = [
  R({
    id: "r-roti-macan",
    feeRule: { amount: 10000, unit: "pcs" },
    feeOverrides: [{ match: "bundle", amount: 35000, unit: "bundling" }],
    instagram: "rotimacan",
    slug: "roti-macan",
    name: "Roti Macan",
    description: "Roti artisan sourdough yang sering jadi incaran buat oleh-oleh, plus pastry dan salt bread. Antriannya panjang, jadi biar kami yang antri.",
    tone: "#FFE08A",
    category: "Roti & Bakery",
    location: "Buah Batu, Bandung",
    address: "Buah Batu 129, Bandung",
    hours: "Minggu–Kamis 07.00–18.00 · Jumat 13.00–18.00",
    menuCategories: ["Roti Macan", "Pastry", "Salt Bread", "Paket"],
    notes: "Beberapa paket di toko termasuk bonus 1 minuman. Minuman gak ikut dijastip.",
    featured: true,
    popular: true,
    createdAt: "2026-10-01",
  }),
  R({
    id: "r-roti-merak",
    feeRule: { amount: 15000, unit: "pcs", minQty: 3 },
    instagram: "rotimerak",
    slug: "toko-roti-merak",
    name: "Toko Roti Merak",
    description: "Roti Merak dengan isian keju dan cokelat, bisa ditambah krim. Ada juga menu susu, kopi, teh susu, dan kombucha.",
    tone: "#BDE8CB",
    category: "Roti & Bakery",
    location: "Jl. Merak, Bandung",
    address: "Jl. Merak No. 4, Kota Bandung",
    menuCategories: ["Roti", "Krim", "Minuman Susu", "Minuman Kopi", "Teh Susu", "Kombucha"],
    notes: "Harga di menu toko untuk satu pcs.",
    featured: true,
    popular: true,
    createdAt: "2026-10-08",
  }),
  R({
    id: "r-puln",
    feeRule: { amount: 35000, unit: "box" },
    instagram: "puln__",
    slug: "puln",
    name: "Puln",
    description: "Dessert kataifi dengan signature pistachio cream. Tersedia ukuran personal dan sharing.",
    tone: "#D7E4B0",
    category: "Dessert",
    location: "Bandung",
    menuCategories: ["Kataifi"],
    featured: true,
    createdAt: "2026-11-20",
  }),
  R({
    id: "r-tji-laki-9",
    feeRule: { amount: 20000, unit: "box" },
    feeOverrides: [{ match: "drink", amount: 5000, unit: "cup" }],
    instagram: "tjilaki9",
    slug: "tji-laki-9",
    name: "Tji Laki 9",
    description: "Toko bolu dan kue yang dikenal dengan bolu pisangnya. Ada bolu potong, kue ngeprul, dan minuman khas Tji Laki.",
    tone: "#EFC1D2",
    category: "Dessert",
    location: "Jl. Cilaki, Bandung",
    address: "Jl. Cilaki No. 9, Bandung",
    menuCategories: ["Bolu", "Bolu Potong", "Kue Ngeprul", "Minuman Khas", "Kopi Klasik"],
    featured: true,
    popular: true,
    createdAt: "2026-10-15",
  }),
  R({
    id: "r-sepotong-warisan",
    feeRule: { amount: 20000, unit: "box" },
    instagram: "sepotongwarisan",
    slug: "sepotong-warisan",
    name: "Sepotong Warisan",
    description: "Kue oleh-oleh Bandung: kue marmer resep Warisan, pastri saritem, dan aneka camilan khas.",
    tone: "#CDD0F5",
    category: "Dessert",
    location: "Bandung",
    menuCategories: ["Kue Warisan", "Pastri", "Camilan"],
    notes: "Menu dine-in (kue dengan salted cream) gak ikut dijastip.",
    featured: true,
    createdAt: "2026-11-28",
    infoVerified: false,
  }),
  R({
    id: "r-salt",
    feeRule: { amount: 10000, unit: "pcs" },
    slug: "salt-saltbread",
    name: "Salt Saltbread",
    description: "Spesialis saltbread dengan banyak varian isian, plus shokupan lembut.",
    tone: "#FDE3EE",
    category: "Roti & Bakery",
    location: "Bandung",
    instagram: "salt.saltbread",
    menuCategories: ["Saltbread", "Shokupan"],
    createdAt: "2026-12-05",
  }),
  R({
    id: "r-rochi",
    feeRule: { amount: 10000, unit: "roti" },
    slug: "rochi",
    name: "Rochi",
    description: "Roti mochi: roti lembut dengan mochi kenyal di dalamnya. Ada rasa klasik dan menu musiman.",
    tone: "#C3DBEE",
    category: "Roti & Bakery",
    location: "Jl. RE Martadinata, Bandung",
    address: "Jl. RE Martadinata No. 61, Bandung",
    instagram: "rochibandung",
    menuCategories: ["Klasik", "Spesial"],
    createdAt: "2026-12-05",
  }),
  R({
    id: "r-bolu-bakar-tunggal",
    feeRule: { amount: 20000, unit: "box" },
    slug: "bolu-bakar-tunggal",
    name: "Bolu Bakar Tunggal",
    description: "Bolu bakar rasa manis, asin, sampai mix. Varian best seller-nya roombutter, cokelat, dan keju.",
    tone: "#F6CDB0",
    category: "Dessert",
    location: "Bandung",
    instagram: "bolubakartunggal_",
    menuCategories: ["Rasa Manis", "Rasa Asin", "Rasa Mix"],
    notes: "Mix 2 rasa atau lebih: +Rp15.000/rasa dari harga tertinggi. Tambah topping pisang raja bulu +Rp5.000. Request mix tulis di catatan pesanan.",
    createdAt: "2026-12-05",
  }),
  R({
    id: "r-tahu-priangan",
    feeRule: { amount: 10000, unit: "pcs" },
    instagram: "tahupriangan",
    slug: "tahu-priangan",
    name: "Tahu Priangan",
    description: "Perusahaan Tahu Priangan: tahu goreng dan kukus aneka isian, pudding tahu, kembang tahu, dan susu kedele.",
    tone: "#FFD3B0",
    category: "Snack",
    location: "Jl. Pasirkaliki, Bandung",
    address: "Ruko Paskal Hypersquare Blok G.2, Jl. Pasirkaliki, Bandung",
    menuCategories: ["Tahu Goreng", "Tahu Kukus", "Dessert", "Minuman", "Oleh-oleh"],
    createdAt: "2026-12-05",
  }),
  R({
    id: "r-batagor-kahuripan",
    feeRule: { amount: 20000, unit: "box" },
    instagram: "batagorkahuripan",
    slug: "batagor-kahuripan",
    name: "Batagor Kahuripan",
    description: "Batagor, siomay, dan baso tahu. Ada versi vacuum pack yang pas banget buat dibawa ke luar kota.",
    tone: "#F8BFB4",
    category: "Makanan Berat",
    location: "Bandung",
    menuCategories: ["Vacuum Pack", "Menu Porsi", "Menu Satuan", "Tambahan"],
    createdAt: "2026-12-05",
  }),
  R({
    id: "r-brownies-tjihapit",
    feeRule: { amount: 20000, unit: "box" },
    instagram: "brownies.tjihapitt",
    slug: "brownies-tjihapit",
    name: "Brownies Tjihapit",
    description: "Brownies fudgy yang dipanggang tiap hari. Bisa beli satu loyang utuh atau per slice.",
    tone: "#E3CDBF",
    category: "Dessert",
    location: "Bandung",
    menuCategories: ["Brownies Whole", "Brownies Slice", "Special Cup", "Minuman"],
    notes: "Add-on topping khusus dine-in, jadi gak ikut dijastip.",
    createdAt: "2026-12-05",
  }),
  R({
    id: "r-bolen-tjihapit",
    feeRule: { amount: 20000, unit: "box" },
    instagram: "bolentjihapit",
    slug: "bolen-tjihapit",
    name: "Bolen Tjihapit",
    description: "Bolen manis dan asin dengan kulit pastry berlapis, plus cheese roll dan choco roll.",
    tone: "#F5DDB4",
    category: "Roti & Bakery",
    location: "Bandung",
    menuCategories: ["Bolen Manis", "Bolen Asin", "Roll", "Tambahan"],
    createdAt: "2026-12-05",
  }),
  R({
    id: "r-subur-jaya",
    feeRule: { amount: 10000, unit: "pcs", boxMultiple: 6 },
    instagram: "donatsuburjaya",
    slug: "subur-jaya",
    name: "Subur Jaya",
    description: "Donat aneka rasa, dari donat gula klasik, mochi, vla, sampai brioche. Ada menu musiman juga.",
    tone: "#FFF3C4",
    category: "Roti & Bakery",
    location: "Bandung",
    menuCategories: ["Donat", "Donat Mochi & Vla", "Donat Brioche", "Seasonal"],
    notes: "Harga minuman di papan menu gak kebaca, jadi belum dimasukin.",
    createdAt: "2026-12-05",
  }),
];

type Item = [name: string, price: number, unit?: string, description?: string, opts?: { popular?: boolean; noBatch?: boolean; stock?: Product["stock"] }];

const ALL_BATCHES = ["b14", "b15"];
const counters: Record<string, number> = {};
const out: Product[] = [];

const slug = (t: string) =>
  t
    .toLowerCase()
    .replace(/&/g, "dan")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

type MenuDefaults = { noBatch?: boolean; isDrink?: boolean; isBundle?: boolean };

function menu(restaurantId: string, category: string, items: Item[], defaults: MenuDefaults = {}) {
  const restaurant = RESTAURANTS.find((r) => r.id === restaurantId);
  for (const [name, price, unit, description, opts = {}] of items) {
    counters[restaurantId] = (counters[restaurantId] ?? 0) + 1;
    const n = counters[restaurantId];
    const noBatch = opts.noBatch ?? defaults.noBatch;
    const stock = opts.stock ?? "in-stock";
    const flags = { isBundle: !!defaults.isBundle, isDrink: !!defaults.isDrink, feeOverride: null };
    const fee = resolveFee(flags, restaurant);
    out.push({
      id: `${restaurantId.slice(2)}-${String(n).padStart(2, "0")}`,
      restaurantId,
      slug: slug(name),
      name,
      description: description ?? `${name} dari menu toko.`,
      image: "",
      price,
      jastipFee: fee.amount,
      feeUnit: fee.unit,
      ...flags,
      category,
      stock,
      isAvailable: stock !== "sold-out",
      batchIds: noBatch ? [] : ALL_BATCHES,
      popular: opts.popular,
      unit,
    });
  }
}

const drink: MenuDefaults = { isDrink: true, noBatch: true };
const drinkJastip: MenuDefaults = { isDrink: true };
const bundle: MenuDefaults = { isBundle: true };

menu("r-roti-macan", "Roti Macan", [
  ["Parmesan Choco", 38000, "1 pcs", "Roti sourdough cokelat dengan parmesan."],
  ["Cranberry Cheese", 38000, "1 pcs", "Roti sourdough isi cranberry dan keju."],
  ["Double Choco", 38000, "1 pcs", "Roti sourdough cokelat dobel."],
  ["OG Chicken Floss & Chive Cream", 38000, "1 pcs", "Abon ayam dengan chive cream."],
  ["Spicy Chicken Floss & Chive Cream", 38000, "1 pcs", "Abon ayam pedas dengan chive cream."],
]);
menu("r-roti-macan", "Pastry", [
  ["Butter Croissant", 28000, "1 pcs"],
  ["Pain au Beef & Cheese", 35000, "1 pcs", "Pastry isi daging sapi dan keju."],
  ["Pain au Chocolate", 35000, "1 pcs", "Pastry isi cokelat."],
]);
menu("r-roti-macan", "Salt Bread", [
  ["Salt Bread Original", 28000, "1 pcs"],
  ["Salt Bread Matcha Yame", 32000, "1 pcs"],
  ["Salt Bread Black Sesame", 30000, "1 pcs"],
]);
menu("r-roti-macan", "Paket", [
  ["All in Cage", 217000, "6 roti", "2 Cranberry Cheese, 1 Parmesan Choco, 1 Double Choco, 1 OG Chicken Floss & Chive Cream, 1 Spicy Chicken Floss & Chive Cream."],
  ["Lab's Fave", 153000, "4 roti", "2 Cranberry Cheese, 1 Parmesan Choco, 1 Double Choco."],
  ["Cranberry Roar", 185000, "5 roti", "5 Cranberry Cheese."],
  ["Choco Quake", 153000, "4 roti", "2 Double Choco, 2 Parmesan Choco."],
  ["Flaky Trio", 95000, "3 pastry", "1 Pain au Beef & Cheese, 1 Butter Croissant, 1 Pain au Chocolate."],
  ["Salt Bread Hunter (4)", 115000, "4 pcs", "2 Original, 1 Matcha Yame, 1 Black Sesame."],
  ["Salt Bread Hunter (6)", 160000, "6 pcs", "2 Original, 2 Matcha Yame, 2 Black Sesame."],
], bundle);

menu("r-roti-merak", "Roti", [
  ["Roti Merak Keju", 35000, "1 pcs"],
  ["Roti Merak Cokelat Keju", 35000, "1 pcs"],
  ["Roti Merak Dobel Cokelat", 35000, "1 pcs"],
]);
menu("r-roti-merak", "Krim", [
  ["Krim Keju", 15000, "1 pcs", "Tambahan krim keju."],
  ["Krim Cokelat", 15000, "1 pcs", "Tambahan krim cokelat."],
  ["Krim Asin", 15000, "1 pcs", "Tambahan krim asin."],
]);
menu("r-roti-merak", "Minuman Susu", [
  ["Susu Merak Original", 29000],
  ["Susu Merak Butterscotch", 29000],
  ["Susu Merak Vanilla", 29000],
  ["Susu Merak Cokelat", 29000],
  ["Susu Merak Strawberry", 29000],
], drink);
menu("r-roti-merak", "Minuman Kopi", [
  ["Es Kopi Susu Merak", 29000],
  ["Americano (Hot/Ice)", 29000],
  ["Cold Brew Cream (Montblanc)", 35000],
  ["Latte (Hot/Ice)", 35000],
  ["Hot Cappucino", 35000],
], drink);
menu("r-roti-merak", "Teh Susu", [
  ["Teh Susu Merak Matcha", 35000],
  ["Teh Susu Merak Earl Grey", 35000],
], drink);
menu("r-roti-merak", "Kombucha", [
  ["Kombucha Black Tea", 35000],
  ["Kombucha Pineapple", 35000],
  ["Kombucha Mango Mint", 35000],
], drink);

menu("r-puln", "Kataifi", [
  ["Kataifi Rolls · Personal", 70000, "5 rolls", "Renyah di luar, creamy di dalam. Berisi signature pistachio cream PULN dengan saus cokelat."],
  ["Kataifi Rolls · Sharing", 130000, "10 rolls", "Renyah di luar, creamy di dalam. Berisi signature pistachio cream PULN dengan saus cokelat."],
  ["Kataifi Berry · Personal", 80000, "personal", "Sponge cake dengan mix cream, crunchy kataifi pistachio, saus cokelat, dan potongan strawberry segar."],
  ["Kataifi Berry · Sharing", 150000, "sharing", "Sponge cake dengan mix cream, crunchy kataifi pistachio, saus cokelat, dan potongan strawberry segar."],
  ["Kataifi Crunch · Personal", 70000, "personal", "Rice pudding, mix cream, feuilletine, pistachio, dan saus cokelat. Taburan kataifi dipisah biar tetap renyah."],
  ["Kataifi Crunch · Sharing", 130000, "sharing", "Rice pudding, mix cream, feuilletine, pistachio, dan saus cokelat. Taburan kataifi dipisah biar tetap renyah."],
]);

menu("r-tji-laki-9", "Bolu", [
  ["Bolu Pisang Kacang", 140000, "1 loyang"],
  ["Bolu Pisang Strawberry", 140000, "1 loyang"],
  ["Bolu Pisang Coklat", 140000, "1 loyang"],
  ["Bolu Pisang Keju", 140000, "1 loyang"],
]);
menu("r-tji-laki-9", "Bolu Potong", [
  ["Bolu Potong Butter Cinnamon", 25000, "1 potong", "Varian butter cinnamon (Jambi, Sumatra)."],
  ["Bolu Potong Butter Vanilla", 25000, "1 potong", "Varian butter vanilla (Minahasa, Sulawesi Utara)."],
  ["Bolu Potong Butter Strawberry", 25000, "1 potong", "Varian butter strawberry (Ciwidey, Jawa Barat)."],
]);
menu("r-tji-laki-9", "Kue Ngeprul", [
  ["Kue Ngeprul Roombutter", 75000],
  ["Kue Ngeprul Cashew Nut", 75000],
  ["Kue Ngeprul Cookies & Cream", 75000],
]);
menu("r-tji-laki-9", "Minuman Khas", [
  ["Es Kopi Tji Laki", 28000],
  ["Es Kopi Tji Laki Earl Grey", 28000],
  ["Hojicha Susu", 25000],
  ["Matcha Susu", 25000],
  ["Chai Susu", 25000],
  ["Chai Kopi Susu", 25000],
  ["Earl Grey Jahe Susu", 28000],
  ["Coklat Susu Tji Laki", 25000],
  ["Kunyit Susu", 25000],
  ["Creamy Teh Strawberry", 25000],
  ["Teh Kayu Manis", 25000],
  ["Cincau Tji Laki", 25000],
], drinkJastip);
menu("r-tji-laki-9", "Kopi Klasik", [
  ["Espresso", 25000],
  ["Americano (Hot/Ice)", 25000],
  ["Cappuccino (Hot/Ice)", 25000],
  ["Latte (Hot/Ice)", 25000],
], drinkJastip);

menu("r-sepotong-warisan", "Kue Warisan", [
  ["Kue Warisan Original", 139000, "1 loaf", "Kue marmer resep Warisan dengan cokelat vanila."],
  ["Kue Warisan Pandan Keju", 149000, "1 loaf", "Kue marmer resep Warisan rasa keju dan pandan."],
  ["Kue Warisan Resep Ibu (Premium)", 349000, "1 loaf", "Kue marmer resep asli Warisan, perpaduan cokelat dan vanila, dipanggang dengan full butter Wijsman."],
]);
menu("r-sepotong-warisan", "Pastri", [["Pastri Saritem", 149000, "8 pcs/box", "Pastry sausage brood isi daging sapi cincang dan keju."]]);
menu("r-sepotong-warisan", "Camilan", [
  ["Telur Gabus Keju", 35000, "1 pack", "Bagian dari aneka camilan Warisan.", { popular: true }],
  ["Pisang Aroma", 35000, "1 pack", "Bagian dari aneka camilan Warisan."],
  ["Sale Pisang", 35000, "1 pack", "Bagian dari aneka camilan Warisan.", { popular: true }],
  ["Tempe Sagu", 35000, "1 pack", "Bagian dari aneka camilan Warisan."],
  ["Kacang Bandung", 35000, "1 pack", "Bagian dari aneka camilan Warisan."],
]);

menu("r-salt", "Saltbread", [
  ["Saltbread Plain", 12000, "1 pcs"],
  ["Saltbread Cinnamon", 16000, "1 pcs"],
  ["Saltbread Chocolate", 16000, "1 pcs"],
  ["Saltbread Cheese", 16000, "1 pcs"],
  ["Saltbread Strawberry Butter", 16000, "1 pcs"],
  ["Saltbread Coffee Butter", 16000, "1 pcs"],
  ["Saltbread Red Bean Butter", 18000, "1 pcs"],
  ["Saltbread Ham & Cheese", 18000, "1 pcs"],
  ["Saltbread Garlic Cream Cheese", 19000, "1 pcs"],
  ["Saltbread Floss Mayo", 19000, "1 pcs"],
  ["Saltbread Egg Mayo Truffle", 21000, "1 pcs"],
  ["Saltbread Truffle Butter", 21000, "1 pcs"],
  ["Saltbread Strawberry Cream Cheese", 21000, "1 pcs"],
  ["Saltbread Cheesecake", 29000, "1 pcs"],
  ["Saltbread Pistachio Choco", 30000, "1 pcs"],
]);
menu("r-salt", "Shokupan", [
  ["Shokupan Plain", 25000, "1 loaf"],
  ["Shokupan Double Cheese", 35000, "1 loaf"],
  ["Shokupan Double Choco", 35000, "1 loaf"],
  ["Shokupan Smoked Beef & Cheese", 37000, "1 loaf"],
  ["Shokupan Matcha Cranberry", 37000, "1 loaf"],
]);

menu("r-rochi", "Klasik", [
  ["Rochi Peanut", 15000, "1 pcs", "Roti kacang tanah dengan wijen yang bikin renyah tiap gigitan."],
  ["Rochi Red Bean", 15000, "1 pcs", "Roti kacang merah, salah satu dari tiga rasa klasik Rochi."],
]);
menu("r-rochi", "Spesial", [
  ["Rochi Spicy Mayo Nugget Kanzler", 23000, "1 pcs", "Menu musiman favorit: nugget pedas Kanzler dengan spicy mayo homemade.", { popular: true }],
  ["Rochi Callebaut Chocolate", 23000, "1 pcs", "Roti lembut dan mochi kenyal isi Callebaut dark chocolate 54%."],
  ["Rochi Cranberry Creamcheese", 22000, "1 pcs", "Cranberry kering dan keju dalam mochi kenyal dan roti lembut."],
  ["Rochi Savory Beef", 21000, "1 pcs", "Ayam cincang dan abon sapi gurih manis."],
]);

menu("r-bolu-bakar-tunggal", "Rasa Manis", [
  ["Bolu Bakar Roombutter", 54000, "1 loyang", undefined, { popular: true }],
  ["Bolu Bakar Cokelat", 75000, "1 loyang", undefined, { popular: true }],
  ["Bolu Bakar Keju", 65000, "1 loyang", undefined, { popular: true }],
  ["Bolu Bakar Keju Spesial", 80000, "1 loyang"],
  ["Bolu Bakar Roomberrybutter", 75000, "1 loyang", "Perpaduan roombutter dengan strawberry Italia premium."],
  ["Bolu Bakar Strawberry", 54000, "1 loyang", "Selai strawberry impor dengan campuran buah strawberry asli."],
  ["Bolu Bakar Blueberry", 80000, "1 loyang", "Selai blueberry impor dengan campuran buah blueberry asli."],
  ["Bolu Bakar Kacang Cokelat", 75000, "1 loyang"],
  ["Bolu Bakar Peanut Butter", 50000, "1 loyang", "Isian kacang pindakas."],
  ["Bolu Bakar Kopi", 57500, "1 loyang"],
  ["Bolu Bakar Nanas", 50000, "1 loyang"],
  ["Bolu Bakar Almond Butter", 78000, "1 loyang", "Isian kacang almond."],
  ["Bolu Bakar Kelapa Susu", 48000, "1 loyang"],
  ["Bolu Bakar Durian Musang King Impor", 225000, "1 loyang"],
  ["Bolu Bakar Durian Montong Lokal", 100000, "1 loyang"],
  ["Bolu Bakar Pisang Keju", 70000, "1 loyang", "Menu baru. Manisnya pisang dan gurihnya keju."],
  ["Bolu Bakar Pisang Cokelat", 80000, "1 loyang", "Menu baru. Pisang dan cokelat premium."],
]);
menu("r-bolu-bakar-tunggal", "Rasa Asin", [
  ["Bolu Bakar Abon / Abon Pedas", 75000, "1 loyang", "Pilih abon biasa atau pedas di catatan pesanan."],
  ["Bolu Bakar Smoked Beef Keju Premium", 115000, "1 loyang", undefined, { popular: true }],
  ["Bolu Bakar Tuna / Tuna Pedas", 65000, "1 loyang", "Pilih tuna biasa atau pedas di catatan pesanan."],
]);
menu("r-bolu-bakar-tunggal", "Rasa Mix", [
  ["Bolu Bakar Roombutter mix Keju", 80000, "1 loyang", undefined, { popular: true }],
  ["Bolu Bakar Roombutter mix Coklat", 90000, "1 loyang", undefined, { popular: true }],
  ["Bolu Bakar Cokelat mix Keju", 90000, "1 loyang"],
  ["Bolu Bakar Strawberry mix Peanut Butter", 69000, "1 loyang"],
]);

menu("r-tahu-priangan", "Tahu Goreng", [
  ["Tahu Goreng Polos", 17000, "4 pcs"],
  ["Tahu Goreng Pocai", 20000, "4 pcs"],
  ["Tahu Goreng Ayam Kucai", 23000, "4 pcs"],
  ["Tahu Goreng Ayam Udang", 25000, "4 pcs"],
  ["Tahu Goreng Mayo Pedas", 22000, "3 pcs"],
  ["Tahu Goreng Mayo Manis", 21500, "3 pcs"],
  ["Tahu Goreng Ayam Cincang", 25000, "4 pcs"],
  ["Tahu Goreng Jamur Pedas", 20000, "3 pcs"],
  ["Tahu Goreng Sotong", 25000, "3 pcs"],
  ["Tahu Goreng Jagung", 20000, "4 pcs"],
  ["Tahu Goreng Saus Telur", 23000, "4 pcs"],
  ["Tahu Goreng Jagung Saus Telur", 24000, "4 pcs"],
  ["Tahu Goreng Rawit", 26000, "2 pcs"],
  ["Lumpia Tahu", 22000, "3 pcs"],
  ["Tahu Aci", 22000, "6 pcs"],
  ["Kulit Tahu Gulung Renyah", 17000, "4 pcs"],
]);
menu("r-tahu-priangan", "Tahu Kukus", [
  ["Tahu Kukus Polos", 17000, "4 pcs"],
  ["Tahu Kukus Pocai", 20000, "4 pcs"],
  ["Tahu Kukus Ayam Kucai", 23000, "4 pcs"],
  ["Tahu Kukus Ayam Udang", 25000, "4 pcs"],
  ["Tahu Kukus Ayam Cincang", 25000, "4 pcs"],
  ["Tahu Kukus Jamur Pedas", 20000, "4 pcs"],
  ["Tahu Kukus Sotong", 25000, "3 pcs"],
  ["Tahu Kukus Jagung", 20000, "4 pcs"],
  ["Tahu Kukus Saus Telur", 23000, "4 pcs"],
  ["Tahu Kukus Jagung Saus Telur", 24000, "4 pcs"],
]);
menu("r-tahu-priangan", "Dessert", [
  ["Pudding Tahu Kacang Merah", 29000],
  ["Pudding Tahu Ketan Hitam", 29000],
  ["Pudding Tahu Longan Jelly", 29000],
  ["Pudding Tahu Saus Mangga", 29000],
  ["Pudding Strawberry", 29000],
  ["Kembang Tahu Priangan", 22000],
  ["Kembang Tahu Ronde", 28000],
]);
menu("r-tahu-priangan", "Minuman", [
  ["Susu Kedele Original (Panas/Dingin)", 13000],
  ["Susu Kedele Sweet (Panas/Dingin)", 13000],
  ["Susu Kedele Jahe (Panas/Dingin)", 14000],
  ["Susu Kedele Coklat (Panas/Dingin)", 24000],
  ["Susu Kedele Kacang Merah (Panas/Dingin)", 15000],
  ["Susu Kedele Wijen Hitam (Panas/Dingin)", 16000],
  ["Susu Kedele Moka (Panas/Dingin)", 15000],
  ["Air Mineral", 6000],
], drink);
menu("r-tahu-priangan", "Oleh-oleh", [
  ["Eastern Chili Oil Hot", 42500, "1 botol"],
  ["Eastern Chili Oil Light", 42500, "1 botol"],
]);

menu("r-batagor-kahuripan", "Vacuum Pack", [
  ["Vacuum Pack Batagor / Tahu", 40000, "5 pcs", "Batagor atau tahu dalam kemasan vakum, awet buat perjalanan."],
  ["Vacuum Pack Pangsit", 40000, "5 pcs"],
  ["Vacuum Pack Siomay Goreng", 40000, "5 pcs"],
  ["Vacuum Pack Baso Goreng", 30000, "5 pcs"],
  ["Vacuum Pack Baso Tahu", 40000, "5 pcs"],
  ["Vacuum Pack Siomay Kukus", 40000, "5 pcs"],
]);
menu("r-batagor-kahuripan", "Menu Porsi", [
  ["Batagor Kering", 24000, "isi 3", "Tahu, pangsit goreng, dan siomay goreng + bumbu kacang."],
  ["Batagor Kuah", 24000, "isi 3", "Tahu, pangsit goreng, dan siomay goreng + kuah kaldu."],
  ["Baso Tahu Porsi", 24000, "isi 3", "Tahu dan siomay kukus + bumbu kacang."],
  ["Baso Goreng Porsi", 24000, "isi 4", "Baso goreng + saus asam manis."],
]);
menu("r-batagor-kahuripan", "Menu Satuan", [
  ["Batagor / Tahu Satuan", 8000, "1 pcs"],
  ["Pangsit Satuan", 8000, "1 pcs"],
  ["Siomay Goreng Satuan", 8000, "1 pcs"],
  ["Baso Goreng Satuan", 6000, "1 pcs"],
  ["Baso Tahu Satuan", 8000, "1 pcs"],
  ["Siomay Kukus Satuan", 8000, "1 pcs"],
]);
menu("r-batagor-kahuripan", "Tambahan", [
  ["Dus Kecil", 10000, "1 dus"],
  ["Dus Besar", 15000, "1 dus"],
  ["Bumbu Pecel", 6000, "1 porsi"],
]);

menu("r-brownies-tjihapit", "Brownies Whole", [
  ["Brownies Original · Whole", 80000, "1 loyang", "Classic fudgy brownies, cokelatnya pekat dan moist."],
  ["Brownies Ovomaltine · Whole", 128000, "1 loyang", "Brownies cokelat dengan topping ovomaltine yang crunchy."],
  ["Brownies Cheese · Whole", 120000, "1 loyang", "Brownies cokelat dengan layer keju gurih di atasnya."],
  ["Brownies Pistachio Kunafa · Whole", 145000, "1 loyang", "Brownies cokelat dengan topping pistachio kunafa yang renyah."],
  ["Smore Brownies · Whole", 110000, "1 loyang", "Brownies dengan topping marshmallow dan taburan chocochip."],
]);
menu("r-brownies-tjihapit", "Brownies Slice", [
  ["Brownies Original · Slice", 25000, "1 slice", "Classic fudgy brownies, cokelatnya pekat dan moist."],
  ["Brownies Ovomaltine · Slice", 35000, "1 slice", "Brownies cokelat dengan topping ovomaltine yang crunchy."],
  ["Brownies Cheese · Slice", 30000, "1 slice", "Brownies cokelat dengan layer keju gurih di atasnya."],
  ["Brownies Pistachio Kunafa · Slice", 42000, "1 slice", "Brownies cokelat dengan topping pistachio kunafa yang renyah."],
  ["Smore Brownies · Slice", 28000, "1 slice", "Brownies dengan topping marshmallow dan taburan chocochip."],
]);
menu("r-brownies-tjihapit", "Special Cup", [
  ["Strawberry Dubai Ube Cup", 85000, "1 cup", "Strawberry segar, dubai kunafa pistachio, dengan lelehan cokelat Callebaut."],
]);
menu("r-brownies-tjihapit", "Minuman", [
  ["Tiramisu Latte", 20000],
  ["Es Kopi Susu", 18000],
  ["Matcha Latte", 23000],
  ["Iced Earl Grey Milk Tea", 23000],
], drink);

menu("r-bolen-tjihapit", "Bolen Manis", [
  ["Bolen Coklat Kacang", 57000, "1 box"],
  ["Bolen Krim Keju", 57000, "1 box"],
  ["Bolen Pisang Keju Cokelat", 58000, "1 box"],
]);
menu("r-bolen-tjihapit", "Bolen Asin", [
  ["Bolen Smoked Beef", 63000, "1 box"],
  ["Bolen Daging Sapi Cincang", 63000, "1 box"],
]);
menu("r-bolen-tjihapit", "Roll", [
  ["Cheese Roll", 55000, "1 box", "Menu baru."],
  ["Choco Roll", 60000, "1 box", "Menu baru."],
]);
menu("r-bolen-tjihapit", "Tambahan", [
  ["Tambahan Honey Brown Butter", 18000, "1 porsi", "Tambahan buat bolen manis."],
  ["Tambahan Creamy Garlic Butter", 18000, "1 porsi", "Tambahan buat bolen asin."],
]);

menu("r-subur-jaya", "Donat", [
  ["Donat Gula", 10000, "1 pcs"],
  ["Donat Kayu Manis", 10000, "1 pcs"],
  ["Donat Glaze Klasik", 11000, "1 pcs"],
  ["Donat Matcha", 15000, "1 pcs"],
  ["Donat Coklat", 18000, "1 pcs"],
  ["Donat Jasmin", 16000, "1 pcs"],
  ["Donat Pistachio", 18000, "1 pcs"],
  ["Donat Frambozen", 16000, "1 pcs"],
  ["Donat Lemon", 16000, "1 pcs"],
  ["Donat Keju", 13500, "1 pcs"],
  ["Donat Abon", 16000, "1 pcs"],
  ["Donat Sapi Asap + Telur Mayo", 18000, "1 pcs"],
]);
menu("r-subur-jaya", "Donat Mochi & Vla", [
  ["Donat Mochi Coklat", 18000, "1 pcs"],
  ["Donat Mochi Wijen Hitam", 18000, "1 pcs"],
  ["Donat Vla Vanila", 18000, "1 pcs"],
  ["Donat Vla Coklat", 19500, "1 pcs"],
]);
menu("r-subur-jaya", "Donat Brioche", [
  ["Donat Brioche Labu", 12500, "1 pcs"],
  ["Donat Brioche Coklat", 18000, "1 pcs"],
  ["Donat Brioche Matcha", 18000, "1 pcs"],
  ["Donat Beri & Krim Keju", 18000, "1 pcs"],
]);
menu("r-subur-jaya", "Seasonal", [
  ["Anko Matcha", 16000, "1 pcs", "Menu musiman."],
  ["Brioche Meses", 18000, "1 pcs", "Menu musiman."],
  ["Coklat Hazelnut", 19000, "1 pcs", "Menu musiman."],
  ["Coklat Mint", 18000, "1 pcs", "Menu musiman."],
  ["Dubai Pistachio", 28500, "1 pcs", "Menu musiman. Ada batas pembelian per orang, cek ke admin."],
  ["Susu Krispi", 19000, "1 pcs", "Menu musiman."],
  ["Sacher", 19000, "1 pcs", "Menu musiman."],
]);

export const PRODUCTS: Product[] = out;

export function pid(restaurantId: string, name: string) {
  const p = out.find((x) => x.restaurantId === restaurantId && x.name === name);
  if (!p) throw new Error(`menu not found: ${name}`);
  return p.id;
}
