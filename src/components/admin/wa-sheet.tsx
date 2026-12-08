"use client";

import { useMemo, useState } from "react";
import { BellOff, Check, ChevronRight, Copy, MessageCircle, Pause, Play, RotateCcw, Star } from "lucide-react";
import { Modal } from "@/components/modal";
import { errorMessage } from "@/lib/api";
import { openBatches } from "@/lib/availability";
import { useWaLogs } from "@/lib/data/wa-logs";
import { cn, formatDateTime, rupiah } from "@/lib/format";
import {
  BULK_CHOICES,
  bulkChoiceLabel,
  bulkQueueOrder,
  defaultAskDeadline,
  loadWaQueue,
  needsNotify,
  newWaQueue,
  notifiedText,
  parseWaQueue,
  priceDiffLabel,
  queueCurrent,
  queueDone,
  queueMarkSent,
  queueNext,
  queuePause,
  queueProgress,
  queueResume,
  resolveBulkTemplate,
  saveWaQueue,
  stockAskVars,
  STOCK_SUBSTITUTE_MAX,
  type BulkChoice,
  type WaQueue,
} from "@/lib/owner-actions";
import { shortageRefundFor } from "@/lib/shortage";
import { useStore } from "@/lib/store";
import { useNowIso, useNowMs } from "@/lib/use-mounted";
import { closeWaSheet, notifyQueueChange, openWaSheet, queueStorage, useSavedQueueRaw, useWaSheet, type StockAskRequest, type WaSheetRequest } from "@/lib/wa-sheet";
import { adminTemplatesFor, batchVars, lastWaLog, renderOrderMessage, templateDef, waUrl, type WaContext, type WaLog, type WaTemplateId, type WaVars } from "@/lib/wa-templates";
import type { Order } from "@/lib/types";

export function lastSentText(log: WaLog | null, todayIso?: string | null) {
  if (!log) return null;
  const when = todayIso && log.at.slice(0, 10) === todayIso.slice(0, 10) ? log.at.slice(11, 16) : formatDateTime(log.at);
  return `Dikabari: ${log.label} · ${when}`;
}

function useWaContext(): WaContext {
  const { paymentSettings, batches } = useStore();
  const nowMs = useNowMs();
  return { settings: paymentSettings, batches, nowMs: nowMs || Date.parse("2000-01-01T09:00:00+07:00") };
}

function useLogWa() {
  const { adminOrderAction, notify } = useStore();
  return (orderId: string, templateId: WaTemplateId, stockAsk?: { productId: string; deadline: string }) => {
    adminOrderAction(orderId, { action: "wa-log", templateId, ...(stockAsk ? { stockAsk } : {}) }).catch((err) => notify(errorMessage(err, "Gagal mencatat log WA")));
  };
}

function useCopy() {
  const { notify } = useStore();
  return async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify("Teks disalin, tempel di WhatsApp ya");
    } catch {
      notify("Gagal menyalin. Tahan teks di kotak preview lalu salin manual.");
    }
  };
}

function phoneOf(order: Order) {
  return order.queue?.whatsapp || order.whatsapp;
}

export function WaSendButton({ order }: { order: Order }) {
  const logs = useWaLogs(order.id);
  const nowIso = useNowIso();
  const { adminOrderAction, notify } = useStore();
  const [busy, setBusy] = useState(false);
  const pending = needsNotify(order, nowIso);
  const last = lastSentText(lastWaLog(logs), nowIso);
  const manual = order.waNotified?.manual ? notifiedText(order.waNotified, nowIso) : null;
  const markManual = async () => {
    setBusy(true);
    try {
      await adminOrderAction(order.id, { action: "wa-manual" });
      notify("Ditandai sudah dikabari");
    } catch (err) {
      notify(errorMessage(err, "Gagal menandai"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      <button type="button" data-testid="wa-send" className="btn-primary mt-3 min-h-12 w-full !bg-green sm:w-auto" onClick={() => openWaSheet({ orderIds: [order.id], templateId: pending?.templateId })}>
        <MessageCircle className="size-4" /> Kirim WA ke customer
      </button>
      {pending && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span data-testid="unnotified-badge" className="inline-flex items-center gap-1 rounded-full border-2 border-ink bg-yellow px-2.5 py-0.5 text-xs font-bold"><BellOff className="size-3.5" /> Belum dikabari · {templateDef(pending.templateId).label}</span>
          <button type="button" data-testid="wa-manual" disabled={busy} className="min-h-11 text-xs font-semibold underline underline-offset-4" onClick={markManual}>Sudah dikabari manual</button>
        </div>
      )}
      {(manual || last) && <p data-testid="wa-last" className="mt-1 text-xs text-ink/60">{manual && !last ? manual : last}</p>}
    </div>
  );
}

export function WaSheetHost() {
  const request = useWaSheet();
  if (!request) return null;
  return <WaSheet key={`${request.orderIds.join(",")}:${request.templateId ?? ""}:${request.resume ? "r" : ""}`} request={request} />;
}

export function WaQueueResume() {
  const raw = useSavedQueueRaw();
  const request = useWaSheet();
  const queue = useMemo(() => {
    try {
      return raw ? parseWaQueue(JSON.parse(raw)) : null;
    } catch {
      return null;
    }
  }, [raw]);
  if (!queue || queueDone(queue) || request) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-xl border-2 border-ink bg-green/30 p-3 no-print" data-testid="wa-queue-resume">
      <MessageCircle className="size-5 shrink-0" />
      <p className="min-w-0 flex-1 text-sm font-semibold">Kirim WA &quot;{bulkChoiceLabel(queue.choice)}&quot; dijeda di {queueProgress(queue)}</p>
      <button type="button" className="btn-dark btn-sm min-h-11" onClick={() => openWaSheet({ orderIds: queue.orderIds, resume: true })}>
        <Play className="size-4" /> Lanjutkan
      </button>
      <button type="button" className="min-h-11 text-xs font-semibold underline underline-offset-4" onClick={() => { saveWaQueue(queueStorage(), null); notifyQueueChange(); }}>Hapus</button>
    </div>
  );
}

function WaSheet({ request }: { request: WaSheetRequest }) {
  const { orders } = useStore();
  if (request.resume || request.orderIds.length > 1 || request.choice) return <QueueSheet request={request} />;
  const order = orders.find((o) => o.id === request.orderIds[0]);
  if (!order) {
    return (
      <Modal open onClose={closeWaSheet} title="Kirim WA">
        <p className="text-sm">Pesanannya gak ketemu di daftar. Buka dari halaman Orders ya.</p>
      </Modal>
    );
  }
  return <SingleSheet order={order} initial={request.templateId} followUp={request.followUp} stockAsk={request.stockAsk} />;
}

function StockAskFields({ order, ask, picked, onPick, deadline, onDeadline }: { order: Order; ask: StockAskRequest; picked: string[]; onPick: (ids: string[]) => void; deadline: string; onDeadline: (v: string) => void }) {
  const { products } = useStore();
  const item = order.items.find((i) => i.productId === ask.productId);
  if (!item) return null;
  const candidates = products.filter((p) => p.restaurantId === item.restaurantId && p.id !== item.productId && p.isAvailable !== false);
  return (
    <div className="space-y-3 rounded-lg border-2 border-dashed border-ink p-3" data-testid="stock-ask-fields">
      <div>
        <p className="label">Pilihan pengganti (maks {STOCK_SUBSTITUTE_MAX})</p>
        {candidates.length === 0 ? (
          <p className="text-xs text-ink/60">Belum ada menu lain di resto ini.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {candidates.map((p) => {
              const on = picked.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={on}
                  data-testid="stock-sub"
                  disabled={!on && picked.length >= STOCK_SUBSTITUTE_MAX}
                  className={cn("min-h-11 rounded-md border-2 border-ink px-3 text-left text-xs font-bold disabled:opacity-40", on ? "bg-pink" : "bg-paper")}
                  onClick={() => onPick(on ? picked.filter((id) => id !== p.id) : [...picked, p.id])}
                >
                  {on && <Check className="mr-1 inline size-3.5" />}
                  {p.name} · {rupiah(p.price)} <span className="font-semibold text-ink/60">({priceDiffLabel(p.price, item.price)})</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      <div className="max-w-48">
        <label className="label" htmlFor="stock-deadline">Tunggu jawaban sampai</label>
        <input id="stock-deadline" type="time" className="input min-h-12" value={deadline.slice(11, 16)} onChange={(e) => e.target.value && onDeadline(`${deadline.slice(0, 11)}${e.target.value}`)} />
      </div>
    </div>
  );
}

function SingleSheet({ order, initial, followUp, stockAsk }: { order: Order; initial?: WaTemplateId; followUp?: boolean; stockAsk?: StockAskRequest }) {
  const ctx = useWaContext();
  const logWa = useLogWa();
  const copy = useCopy();
  const { products } = useStore();
  const nowIso = useNowIso();
  const logs = useWaLogs(order.id);
  const options = adminTemplatesFor(order);
  const first = initial ?? needsNotify(order, nowIso)?.templateId ?? options[0]?.id ?? "a-payment-verified";
  const [selected, setSelected] = useState<WaTemplateId>(first);
  const [drafts, setDrafts] = useState<Partial<Record<WaTemplateId, string>>>({});
  const [picked, setPicked] = useState<string[]>([]);
  const [deadline, setDeadline] = useState(() => defaultAskDeadline(nowIso ?? new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 16)));
  const askItem = stockAsk ? order.items.find((i) => i.productId === stockAsk.productId) : undefined;
  const asking = selected === "a-stock-ask" && !!stockAsk && !!askItem;
  const extra: WaVars | undefined = asking
    ? stockAskVars({ item: askItem!, shortQty: stockAsk!.shortQty, refund: shortageRefundFor(order, askItem!, stockAsk!.shortQty), substitutes: picked.map((id) => products.find((p) => p.id === id)).filter((p) => !!p), deadline, nowIso })
    : undefined;
  const text = drafts[selected] ?? renderOrderMessage(selected, order, { ...ctx, extra });
  const choices = options.some((o) => o.id === selected) ? options : [{ id: selected, label: templateDef(selected).label, relevant: true, suggested: true }, ...options];
  const last = lastSentText(lastWaLog(logs), nowIso);

  return (
    <Modal
      open
      onClose={closeWaSheet}
      title={followUp ? "Kabari customer" : `Kirim WA ke ${order.customerName}`}
      footer={
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
          {drafts[selected] !== undefined && (
            <button type="button" className="btn-ghost btn-sm col-span-2 min-h-12 sm:mr-auto" onClick={() => setDrafts((d) => ({ ...d, [selected]: undefined }))}>
              <RotateCcw className="size-4" /> Pakai teks template
            </button>
          )}
          <button type="button" data-testid="wa-skip" className="btn-ghost min-h-12" onClick={closeWaSheet}>Lewati</button>
          <button type="button" data-testid="wa-copy" className="btn-ghost min-h-12" onClick={() => copy(text)}>
            <Copy className="size-4" /> Salin teks
          </button>
          <a
            data-testid="wa-open"
            href={waUrl(text, phoneOf(order))}
            target="_blank"
            rel="noreferrer"
            className="btn-primary col-span-2 min-h-14 text-base !bg-green"
            onClick={() => {
              logWa(order.id, selected, asking ? { productId: stockAsk!.productId, deadline } : undefined);
              closeWaSheet();
            }}
          >
            <MessageCircle className="size-5" /> Buka WhatsApp
          </a>
        </div>
      }
    >
      <div data-testid="wa-sheet" className="space-y-4">
        <div>
          <p className="font-semibold">{order.customerName} · {order.id}</p>
          <p className="text-xs text-ink/60">+{phoneOf(order)}{last ? ` · ${last}` : ""}</p>
        </div>
        <div role="radiogroup" aria-label="Template WhatsApp" className="flex flex-wrap gap-2">
          {choices.map((o) => (
            <button
              key={o.id}
              type="button"
              role="radio"
              aria-checked={selected === o.id}
              data-testid="wa-template"
              data-template={o.id}
              className={cn("min-h-11 rounded-md border-2 border-ink px-3 text-left text-xs font-bold", selected === o.id ? "bg-pink" : "bg-paper", o.suggested && "ring-2 ring-green ring-offset-1")}
              onClick={() => setSelected(o.id)}
            >
              {o.suggested && <Star className="mr-1 inline size-3.5" />}
              {o.label}
            </button>
          ))}
        </div>
        {asking && (
          <StockAskFields
            order={order}
            ask={stockAsk!}
            picked={picked}
            onPick={(ids) => { setPicked(ids); setDrafts((d) => ({ ...d, "a-stock-ask": undefined })); }}
            deadline={deadline}
            onDeadline={(v) => { setDeadline(v); setDrafts((d) => ({ ...d, "a-stock-ask": undefined })); }}
          />
        )}
        <div>
          <label className="label" htmlFor="wa-text">Preview pesan (boleh diedit)</label>
          <textarea id="wa-text" data-testid="wa-text" className="input min-h-64 font-mono text-[13px] leading-relaxed" value={text} onChange={(e) => setDrafts((d) => ({ ...d, [selected]: e.target.value }))} />
          <p className="mt-1 text-xs text-ink/55">{text.length} karakter</p>
        </div>
      </div>
    </Modal>
  );
}

function QueueSheet({ request }: { request: WaSheetRequest }) {
  const { orders, batches } = useStore();
  const ctx = useWaContext();
  const logWa = useLogWa();
  const copy = useCopy();
  const nowIso = useNowIso();
  const initialChoice: BulkChoice | null = request.choice ?? request.templateId ?? null;
  const [queue, setQueueState] = useState<WaQueue | null>(() => {
    if (request.resume) {
      const saved = loadWaQueue(queueStorage());
      return saved ? queueResume(saved) : null;
    }
    if (!initialChoice) return null;
    const ids = bulkQueueOrder(request.orderIds.map((id) => orders.find((o) => o.id === id)).filter((o): o is Order => !!o)).map((o) => o.id);
    const q = ids.length ? newWaQueue(ids, initialChoice, nowIso ?? "") : null;
    saveWaQueue(queueStorage(), q);
    return q;
  });
  const [choice, setChoice] = useState<BulkChoice>(initialChoice ?? "a-shopping-started");
  const [draft, setDraft] = useState<string | undefined>(undefined);
  const list = bulkQueueOrder(request.orderIds.map((id) => orders.find((o) => o.id === id)).filter((o): o is Order => !!o));
  const batch = openBatches(batches)[0];
  const extra = batch ? batchVars(batch) : undefined;

  const setQueue = (q: WaQueue | null) => {
    setQueueState(q);
    saveWaQueue(queueStorage(), q);
    notifyQueueChange();
  };
  const pause = () => {
    if (queue && !queueDone(queue)) setQueue(queuePause(queue));
    closeWaSheet();
  };
  const finish = () => {
    setQueue(null);
    closeWaSheet();
  };

  if (!queue) {
    return (
      <Modal
        open
        onClose={closeWaSheet}
        title="Kabari banyak customer"
        footer={
          <div className="grid grid-cols-2 gap-2 sm:flex sm:justify-end">
            <button type="button" className="btn-ghost min-h-12" onClick={closeWaSheet}>Batal</button>
            <button type="button" data-testid="wa-queue-start" className="btn-primary min-h-12 !bg-green" disabled={!list.length} onClick={() => setQueue(newWaQueue(list.map((o) => o.id), choice, nowIso ?? ""))}>
              <Play className="size-4" /> Mulai kirim
            </button>
          </div>
        }
      >
        <div data-testid="wa-bulk" className="space-y-4">
          <p className="text-sm">{list.length} customer, dikirim satu per satu. Prioritas duluan, lalu yang bayar paling awal.</p>
          <div role="radiogroup" aria-label="Template" className="grid gap-2 sm:grid-cols-2">
            {BULK_CHOICES.map((c) => (
              <button key={c.id} type="button" role="radio" aria-checked={choice === c.id} data-testid="wa-bulk-choice" data-choice={c.id} className={cn("min-h-12 rounded-md border-2 border-ink px-3 text-left text-sm font-bold", choice === c.id ? "bg-pink" : "bg-paper")} onClick={() => setChoice(c.id)}>
                {c.label}
              </button>
            ))}
          </div>
          {choice === "a-batch-new" && !batch && <p className="text-xs font-semibold text-red-700">Belum ada batch yang buka.</p>}
          <ul className="divide-y divide-ink/10 text-sm">
            {list.slice(0, 6).map((o) => <li key={o.id} className="py-1.5"><span className="font-semibold">{o.customerName}</span> <span className="text-xs text-ink/60">{o.id}</span></li>)}
            {list.length > 6 && <li className="py-1.5 text-xs text-ink/60">dan {list.length - 6} lainnya</li>}
          </ul>
        </div>
      </Modal>
    );
  }

  const currentId = queueCurrent(queue);
  const current = currentId ? orders.find((o) => o.id === currentId) : undefined;
  const sent = currentId ? queue.sent.includes(currentId) : false;
  const templateId = current ? resolveBulkTemplate(queue.choice, current) : null;
  const text = current && templateId ? draft ?? renderOrderMessage(templateId, current, { ...ctx, extra: templateId === "a-batch-new" ? extra : undefined }) : "";
  const total = queue.orderIds.length;
  const next = () => {
    setDraft(undefined);
    setQueue(queueNext(queue));
  };

  if (queueDone(queue)) {
    return (
      <Modal open onClose={finish} title="Selesai kirim WA" footer={<div className="flex justify-end"><button type="button" data-testid="wa-queue-close" className="btn-dark min-h-12 w-full sm:w-auto" onClick={finish}>Tutup</button></div>}>
        <div data-testid="wa-queue-done" className="space-y-2 text-sm">
          <p className="font-display text-lg font-bold">{bulkChoiceLabel(queue.choice)}</p>
          <p>{queue.sent.length} terkirim · {total - queue.sent.length} dilewati</p>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={pause}
      title={`Kabari customer · ${queueProgress(queue)}`}
      footer={
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:justify-end">
          <button type="button" data-testid="wa-queue-pause" className="btn-ghost min-h-12" onClick={pause}>
            <Pause className="size-4" /> Jeda
          </button>
          <button type="button" data-testid="wa-copy" className="btn-ghost min-h-12" disabled={!current} onClick={() => copy(text)}>
            <Copy className="size-4" /> Salin teks
          </button>
          {current && !sent ? (
            <a
              data-testid="wa-open"
              href={waUrl(text, phoneOf(current))}
              target="_blank"
              rel="noreferrer"
              className="btn-primary col-span-2 min-h-14 text-base !bg-green"
              onClick={() => {
                if (templateId) logWa(current.id, templateId);
                setQueue(queueMarkSent(queue));
              }}
            >
              <MessageCircle className="size-5" /> Buka WhatsApp
            </a>
          ) : null}
          <button type="button" data-testid="wa-queue-next" className={cn("col-span-2 min-h-14 text-base", current && !sent ? "btn-ghost" : "btn-dark")} onClick={next}>
            {queue.index + 1 >= total ? "Selesai" : "Berikutnya"} <ChevronRight className="size-5" />
          </button>
        </div>
      }
    >
      <div data-testid="wa-queue" className="space-y-3">
        <div className="h-2.5 overflow-hidden rounded-full border-2 border-ink bg-paper">
          <div className="h-full bg-green transition-all" style={{ width: `${(queue.index / total) * 100}%` }} />
        </div>
        <p data-testid="wa-queue-progress" className="text-xs font-bold tabular-nums text-ink/60">{queueProgress(queue)} · {bulkChoiceLabel(queue.choice)}</p>
        {current ? (
          <>
            <div>
              <p className="font-display text-xl font-bold" data-testid="wa-queue-name">{current.customerName}</p>
              <p className="text-sm text-ink/70">{current.id} · +{phoneOf(current)}</p>
              {sent && <p className="mt-1 inline-flex items-center gap-1 text-xs font-bold text-green-800"><Check className="size-4" /> WhatsApp sudah dibuka</p>}
            </div>
            <div>
              <label className="label" htmlFor="wa-queue-text">Preview pesan (boleh diedit)</label>
              <textarea id="wa-queue-text" data-testid="wa-text" className="input min-h-56 font-mono text-[13px] leading-relaxed" value={text} onChange={(e) => setDraft(e.target.value)} />
            </div>
          </>
        ) : (
          <p className="text-sm">Pesanan {currentId} gak ketemu di daftar, lanjut ke berikutnya.</p>
        )}
      </div>
    </Modal>
  );
}
