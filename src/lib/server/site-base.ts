import "server-only";

import { requestOrigin, resolveSiteBase } from "@/lib/site-base";

export function inviteSiteBase(headers: Headers) {
  return resolveSiteBase({
    siteUrl: process.env.SITE_URL,
    requestOrigin: requestOrigin(headers),
    productionHost: process.env.VERCEL_PROJECT_PRODUCTION_URL,
    allowLocal: process.env.ALLOW_LOCAL_SITE_URL === "1",
  });
}
