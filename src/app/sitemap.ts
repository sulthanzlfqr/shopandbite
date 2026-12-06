import type { MetadataRoute } from "next";
import { getCatalog } from "@/lib/server/public-data";
import { siteUrl } from "@/lib/site-url";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const { restaurants } = await getCatalog().catch(() => ({ restaurants: [] }));
  const pages: MetadataRoute.Sitemap = [
    { url: `${base}/`, changeFrequency: "daily", priority: 1 },
    { url: `${base}/restaurants`, changeFrequency: "daily", priority: 0.9 },
    { url: `${base}/ulasan`, changeFrequency: "weekly", priority: 0.6 },
    { url: `${base}/request`, changeFrequency: "weekly", priority: 0.5 },
    { url: `${base}/ketentuan`, changeFrequency: "monthly", priority: 0.3 },
  ];
  for (const r of restaurants) {
    if (r.isAvailable && r.slug) pages.push({ url: `${base}/restaurants/${encodeURIComponent(r.slug)}`, changeFrequency: "weekly", priority: 0.8 });
  }
  return pages;
}
