import type { CatalogData } from "./catalog-data";
import type { Product } from "./types";

export function homeProduct(p: Product): Product {
  const out: Product = {
    id: p.id,
    restaurantId: p.restaurantId,
    slug: p.slug,
    name: p.name,
    description: "",
    image: "",
    price: p.price,
    jastipFee: p.jastipFee,
    feeUnit: p.feeUnit,
    category: p.category,
    stock: p.stock,
    isAvailable: p.isAvailable,
  };
  if (p.feeOverride) out.feeOverride = p.feeOverride;
  if (p.feeGroupId) out.feeGroupId = p.feeGroupId;

  if (p.isBundle) out.isBundle = true;
  if (p.isDrink) out.isDrink = true;
  if (p.foodCategory) out.foodCategory = p.foodCategory;
  if (p.viral) out.viral = true;
  if (p.batchIds?.length) out.batchIds = p.batchIds;
  if (p.excludedBatchIds?.length) out.excludedBatchIds = p.excludedBatchIds;
  if (p.popular) out.popular = true;
  if (p.isDemo) out.isDemo = true;
  return out;
}

export function homeCatalog(catalog: CatalogData): CatalogData {
  return { ...catalog, products: catalog.products.map(homeProduct) };
}
