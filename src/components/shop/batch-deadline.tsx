"use client";

import { useMemo } from "react";
import { BATCH_STILL_OPEN, batchDeadlineNote } from "@/lib/batch-availability";
import { batchState, batchStateText } from "@/lib/batch-status";
import { cn, formatDateTime, formatDay } from "@/lib/format";
import { useStore } from "@/lib/store";
import { useNowIso } from "@/lib/use-mounted";
import type { Batch } from "@/lib/types";

export function useBatchDeadlinePassed(batch: Pick<Batch, "status" | "deadline"> | null | undefined) {
  const nowIso = useNowIso();
  return !!batch && batchDeadlineNote(batch, nowIso)?.kind === "after";
}

export function useBatchState() {
  const { batches } = useStore();
  const nowIso = useNowIso();
  return useMemo(() => batchState(batches, nowIso), [batches, nowIso]);
}

export function BatchStateText({ className }: { className?: string }) {
  const state = useBatchState();
  const { paymentSettings } = useStore();
  return (
    <span data-testid="batch-status" data-kind={state.kind} className={className}>
      {batchStateText(state, { acceptDadakan: paymentSettings.dadakan.acceptDadakan })}
    </span>
  );
}

export function BatchDeadlineText({
  batch,
  prefix = "Order sebelum",
  short,
  className,
  strongClassName,
}: {
  batch: Pick<Batch, "status" | "deadline">;
  prefix?: string;
  short?: boolean;
  className?: string;
  strongClassName?: string;
}) {
  const passed = useBatchDeadlinePassed(batch);
  if (passed) {
    return (
      <span data-testid="batch-deadline" data-kind="after" className={cn("font-semibold", className)}>
        {BATCH_STILL_OPEN}
      </span>
    );
  }
  return (
    <span data-testid="batch-deadline" data-kind="before" className={className}>
      {prefix} <strong className={strongClassName}>{short ? formatDay(batch.deadline) : formatDateTime(batch.deadline)}</strong>
    </span>
  );
}
