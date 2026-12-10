export type SiteBase = { ok: true; base: string; source: "env" | "request" } | { ok: false; base: string | null; reason: string };

export type SiteBaseInput = { siteUrl?: string | null; requestOrigin?: string | null; productionHost?: string | null; allowLocal?: boolean };

const LOCAL_HOST = /^(localhost|0\.0\.0\.0|\[::1\]|::1)$|\.localhost$|\.local$|\.internal$/i;
const IP_HOST = /^\d{1,3}(\.\d{1,3}){3}$/;
const FIX = "Isi SITE_URL di Environment Variables Vercel dengan domain production (contoh https://shopandbite.vercel.app), lalu redeploy.";

export function isLocalHost(host: string) {
  return LOCAL_HOST.test(host) || IP_HOST.test(host);
}

export function isPreviewHost(host: string, productionHost?: string | null) {
  const h = host.toLowerCase();
  if (!h.endsWith(".vercel.app")) return false;
  const prod = productionHost?.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (prod) return h !== prod;
  return /-git-/.test(h) || /-[a-z0-9]{9}-[a-z0-9-]+\.vercel\.app$/.test(h);
}

export function checkSiteBase(raw: string, source: "env" | "request", opts: Pick<SiteBaseInput, "productionHost" | "allowLocal"> = {}): SiteBase {
  const where = source === "env" ? "SITE_URL" : "Alamat situs dari request";
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return { ok: false, base: null, reason: `${where} "${raw}" bukan URL yang valid. ${FIX}` };
  }
  const base = url.origin;
  const host = url.hostname.toLowerCase();
  if (isLocalHost(host)) {
    if (opts.allowLocal) return { ok: true, base, source };
    return { ok: false, base, reason: `${where} masih ${base}, link-nya gak bisa dibuka pelanggan. ${FIX}` };
  }
  if (url.protocol !== "https:") return { ok: false, base, reason: `${where} harus https, sekarang ${base}. ${FIX}` };
  if (isPreviewHost(host, opts.productionHost)) return { ok: false, base, reason: `${where} masih alamat preview Vercel (${base}), bukan domain production. ${FIX}` };
  return { ok: true, base, source };
}

export function resolveSiteBase(input: SiteBaseInput): SiteBase {
  const opts = { productionHost: input.productionHost, allowLocal: input.allowLocal };
  if (input.siteUrl?.trim()) return checkSiteBase(input.siteUrl, "env", opts);
  if (!input.requestOrigin) return { ok: false, base: null, reason: `SITE_URL belum diisi. ${FIX}` };
  const fromRequest = checkSiteBase(input.requestOrigin, "request", opts);
  if (!fromRequest.ok) return { ...fromRequest, reason: `SITE_URL belum diisi. ${fromRequest.reason}` };
  const prod = input.productionHost?.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (prod && !input.allowLocal && new URL(fromRequest.base).hostname !== prod) return { ok: false, base: fromRequest.base, reason: `SITE_URL belum diisi dan ${fromRequest.base} bukan domain production (${prod}). ${FIX}` };
  return fromRequest;
}

export function requestOrigin(headers: Headers) {
  const host = (headers.get("x-forwarded-host") ?? headers.get("host") ?? "").split(",")[0].trim();
  if (!host || !/^[A-Za-z0-9.:[\]-]+$/.test(host)) return null;
  const forwarded = headers.get("x-forwarded-proto")?.split(",")[0].trim().toLowerCase();
  const hostname = host.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
  const proto = forwarded === "http" || forwarded === "https" ? forwarded : isLocalHost(hostname) ? "http" : "https";
  return `${proto}://${host}`;
}
