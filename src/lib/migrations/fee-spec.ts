import type { FeeRule } from "../types";

export type FeeSpec = { id: string; aliases: string[]; feeRule: FeeRule; bundleFee?: number };

export const V13_FEE_SPECS: FeeSpec[] = [
  { id: "r-roti-macan", aliases: ["roti macan"], feeRule: { amount: 10000, unit: "pcs" }, bundleFee: 35000 },
  { id: "r-roti-merak", aliases: ["roti merak", "toko roti merak"], feeRule: { amount: 15000, unit: "pcs", minQty: 3 } },
  { id: "r-puln", aliases: ["puln"], feeRule: { amount: 35000, unit: "box" } },
  { id: "r-tji-laki-9", aliases: ["tji laki 9", "tjilaki 9"], feeRule: { amount: 20000, unit: "box" } },
  { id: "r-sepotong-warisan", aliases: ["sepotong warisan", "bolu warisan"], feeRule: { amount: 20000, unit: "box" } },
  { id: "r-subur-jaya", aliases: ["donat subur jaya", "subur jaya", "subur jaya donat"], feeRule: { amount: 10000, unit: "pcs", boxMultiple: 6 } },
  { id: "r-bolen-tjihapit", aliases: ["bolen tjihapit"], feeRule: { amount: 20000, unit: "box" } },
  { id: "r-brownies-tjihapit", aliases: ["brownies tjihapit"], feeRule: { amount: 20000, unit: "box" } },
  { id: "r-batagor-kahuripan", aliases: ["batagor kahuripan"], feeRule: { amount: 20000, unit: "porsi" } },
  { id: "r-tahu-priangan", aliases: ["tahu priangan"], feeRule: { amount: 10000, unit: "pcs" } },
  { id: "r-bolu-bakar-tunggal", aliases: ["bolu bakar tunggal"], feeRule: { amount: 20000, unit: "box" } },
  { id: "r-rochi", aliases: ["rochi"], feeRule: { amount: 10000, unit: "roti" } },
  { id: "r-salt", aliases: ["salt", "salt saltbread"], feeRule: { amount: 10000, unit: "pcs" } },
];
