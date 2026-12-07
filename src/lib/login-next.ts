export function safeNext(raw: string | null | undefined, fallback = "/account") {
  if (!raw || raw.length > 500) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.includes("\\")) return fallback;
  if (raw === "/login" || raw.startsWith("/login?") || raw.startsWith("/admin")) return fallback;
  return raw;
}

export function loginHref(pathname: string | null | undefined) {
  const next = safeNext(pathname ?? "", "");
  if (!next || next === "/" || next === "/account") return "/login";
  return `/login?next=${encodeURIComponent(next)}`;
}

const IN_APP = /\b(FBAN|FBAV|FB_IAB|Instagram|Line\/|Twitter|TikTok|musical_ly|Bytedance|LinkedInApp|Snapchat)\b|; wv\)/i;

export function inAppBrowser(userAgent: string | null | undefined) {
  return !!userAgent && IN_APP.test(userAgent);
}
