import { tsToLocal } from "./data/convert";
import type { RequestStatus, RestaurantRequest } from "./types";

export type RequestRow = RestaurantRequest & { restaurantSlug?: string | null; mergedIds?: string[] };

export function requestFromDoc(id: string, d: Record<string, unknown>): RequestRow {
  return {
    id,
    name: String(d.name ?? ""),
    instagram: String(d.instagram ?? ""),
    menu: typeof d.menu === "string" ? d.menu : "",
    reason: typeof d.reason === "string" ? d.reason : "",
    status: (d.status as RequestStatus) ?? "review",
    voteCount: Number(d.voteCount ?? 0),
    restaurantId: typeof d.restaurantId === "string" ? d.restaurantId : null,
    restaurantSlug: typeof d.restaurantSlug === "string" ? d.restaurantSlug : null,
    createdBy: String(d.createdBy ?? ""),
    createdAt: tsToLocal(d.createdAt),
    mergedIds: Array.isArray(d.mergedIds) ? (d.mergedIds as string[]) : [],
  };
}

export function publicRequest(row: RequestRow): RequestRow {
  return { ...row, createdBy: "", reason: "", mergedIds: [] };
}
