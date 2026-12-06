import { DEFAULT_MAX_PEOPLE } from "./antri";
import { validateModifierGroups } from "./modifiers";
import { parseOpeningHours } from "./opening-hours";
import type { QueueMenuItem, QueuePlace } from "./types";

function cleanMenu(raw: unknown): QueueMenuItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((m) => {
    const item = m && typeof m === "object" ? (m as Record<string, unknown>) : {};
    if (typeof item.id !== "string" || typeof item.name !== "string" || typeof item.price !== "number") return [];
    const modifiers = validateModifierGroups(item.modifiers);
    return [{ id: item.id, name: item.name, price: item.price, ...(Array.isArray(modifiers) && modifiers.length ? { modifiers } : {}) }];
  });
}

export function queuePlaceFromDoc(id: string, d: Record<string, unknown>): QueuePlace {
  const pre = d.preOrder && typeof d.preOrder === "object" ? (d.preOrder as Record<string, unknown>) : {};
  return {
    id,
    name: typeof d.name === "string" ? d.name : id,
    restaurantId: typeof d.restaurantId === "string" ? d.restaurantId : null,
    address: typeof d.address === "string" ? d.address : "",
    instagram: typeof d.instagram === "string" ? d.instagram : null,
    openingHours: parseOpeningHours(d.openingHours),
    active: d.active === true,
    customerNote: typeof d.customerNote === "string" ? d.customerNote : "",
    maxPeople: typeof d.maxPeople === "number" ? d.maxPeople : DEFAULT_MAX_PEOPLE,
    preOrder: { enabled: pre.enabled === true, required: pre.enabled === true && pre.required === true },
    useRestaurantMenu: d.useRestaurantMenu === true,
    menu: cleanMenu(d.menu),
  };
}

export function safeModifiers(raw: unknown) {
  const groups = validateModifierGroups(raw);
  return Array.isArray(groups) ? groups : [];
}
