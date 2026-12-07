"use client";

import { useStore } from "./store";
import { useNowMs } from "./use-mounted";
import { renderMessage, renderOrderMessage, waUrl, type WaTemplateId, type WaVars } from "./wa-templates";
import type { Order } from "./types";

export function useWaLink() {
  const { paymentSettings, batches } = useStore();
  const nowMs = useNowMs() || Date.parse("2000-01-01T09:00:00+07:00");
  return (templateId: WaTemplateId, order?: Order | null, extra?: WaVars) => {
    const text = order ? renderOrderMessage(templateId, order, { settings: paymentSettings, batches, nowMs, extra }) : renderMessage(templateId, extra ?? {}, paymentSettings);
    return waUrl(text);
  };
}
