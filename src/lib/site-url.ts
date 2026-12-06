export function siteUrl(raw = process.env.NEXT_PUBLIC_SITE_URL) {
  const value = raw?.trim().replace(/\/+$/, "");
  if (value && /^https?:\/\//.test(value)) return value;
  return "http://localhost:3000";
}
