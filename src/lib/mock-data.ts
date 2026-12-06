import type { Batch, FoodCategory } from "./types";
import { PRODUCTS, RESTAURANTS } from "./menu-data";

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
