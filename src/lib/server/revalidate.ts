import "server-only";

import { revalidateTag } from "next/cache";

export const PUBLIC_TAGS = ["catalog", "reviews", "requests"] as const;

export type PublicTag = (typeof PUBLIC_TAGS)[number];

export function isPublicTag(value: unknown): value is PublicTag {
  return typeof value === "string" && (PUBLIC_TAGS as readonly string[]).includes(value);
}

export function expireTags(...tags: PublicTag[]) {
  for (const tag of tags) {
    try {
      revalidateTag(tag, { expire: 0 });
    } catch {}
  }
}

export function refreshTagsInBackground(...tags: PublicTag[]) {
  for (const tag of tags) {
    try {
      revalidateTag(tag, "max");
    } catch {}
  }
}
