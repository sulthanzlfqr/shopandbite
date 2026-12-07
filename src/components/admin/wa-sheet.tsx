"use client";

import { useState } from "react";
import { Check, MessageCircle, RotateCcw, Star } from "lucide-react";
import { Modal } from "@/components/modal";
import { errorMessage } from "@/lib/api";
import { useWaLogs } from "@/lib/data/wa-logs";
import { cn, formatDateTime } from "@/lib/format";
import { useStore } from "@/lib/store";
import { useNowIso, useNowMs } from "@/lib/use-mounted";
import { closeWaSheet, openWaSheet, useWaSheet, type WaSheetRequest } from "@/lib/wa-sheet";
import { adminTemplatesFor, lastWaLog, renderOrderMessage, templateDef, waUrl, type WaContext, type WaLog, type WaTemplateId } from "@/lib/wa-templates";
import type { Order } from "@/lib/types";

export function lastSentText(log: WaLog | null, todayIso?: string | null) {
  if (!log) return null;
  const when = todayIso && log.at.slice(0, 10) === todayIso.slice(0, 10) ? log.at.slice(11, 16) : formatDateTime(log.at);
  return `Terakhir dikirim: ${log.label} · ${when}`;
}

function useWaContext(): WaContext {
  const { paymentSettings, batches } = useStore();
  const nowMs = useNowMs();
  return { settings: paymentSettings, batches, nowMs: nowMs || Date.parse("2000-01-01T09:00:00+07:00") };
}

function useLogWa() {
  const { adminOrderAction, notify } = useStore();
  return (orderId: string, templateId: WaTemplateId) => {
    adminOrderAction(orderId, { action: "wa-log", templateId }).catch((err) => notify(errorMessage(err, "Gagal mencatat log WA")));
  };
}

export function WaSendButton({ order }: { order: Order }) {
  const logs = useWaLogs(order.id);
  const last = lastSentText(lastWaLog(logs), useNowIso());
  return (
    <div>
      <button type="button" data-testid="wa-send" className="btn-primary btn-sm mt-3 min-h-11 !bg-green" onClick={() => openWaSheet({ orderIds: [order.id] })}>
        <MessageCircle className="size-4" /> Kirim WA ke customer
      </button>
      {last && <p data-testid="wa-last" className="mt-1 text-xs text-ink/60">{last}</p>}
    </div>
  );
}

export function WaSheetHost() {
  const request = useWaSheet();
  if (!request) return null;
  return <WaSheet key={`${request.orderIds.join(",")}:${request.templateId ?? ""}`} request={request} />;
}

function WaSheet({ request }: { request: WaSheetRequest }) {
  const { orders } = useStore();
  const list = request.orderIds.map((id) => orders.find((o) => o.id === id)).filter((o): o is Order => !!o);
  if (!list.length) {
    return (
      <Modal open onClose={closeWaSheet} title="Kirim WA">
        <p className="text-sm">Pesanannya gak ketemu di daftar. Buka dari halaman Orders ya.</p>
      </Modal>
    );
  }
  if (list.length === 1) return <SingleSheet order={list[0]} initial={request.templateId} />;
  return <BulkSheet orders={list} templateId={request.templateId ?? "a-shopping-started"} />;
}

function SingleSheet({ order, initial }: { order: Order; initial?: WaTemplateId }) {
  const ctx = useWaContext();
  const logWa = useLogWa();
  const logs = useWaLogs(order.id);
  const options = adminTemplatesFor(order);
  const first = initial ?? options[0]?.id ?? "a-payment-verified";
  const [selected, setSelected] = useState<WaTemplateId>(first);
  const [drafts, setDrafts] = useState<Partial<Record<WaTemplateId, string>>>({});
  const text = drafts[selected] ?? renderOrderMessage(selected, order, ctx);
  const choices = options.some((o) => o.id === selected) ? options : [{ id: selected, label: templateDef(selected).label, relevant: true, suggested: true }, ...options];
  const last = lastSentText(lastWaLog(logs), useNowIso());

  return (
    <Modal
      open
      onClose={closeWaSheet}
      title={`Kirim WA ke ${order.customerName}`}
      footer={
        <div className="flex flex-wrap items-center justify-end gap-2">
          {drafts[selected] !== undefined && (
            <button type="button" className="btn-ghost btn-sm min-h-11 mr-auto" onClick={() => setDrafts((d) => ({ ...d, [selected]: undefined }))}>
              <RotateCcw className="size-4" /> Pakai teks template
            </button>
          )}
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={closeWaSheet}>Tutup</button>
          <a
            data-testid="wa-open"
            href={waUrl(text, order.queue?.whatsapp || order.whatsapp)}
            target="_blank"
            rel="noreferrer"
            className="btn-primary btn-sm min-h-11 !bg-green"
            onClick={() => {
              logWa(order.id, selected);
              closeWaSheet();
            }}
          >
            <MessageCircle className="size-4" /> Buka WhatsApp
          </a>
        </div>
      }
    >
      <div data-testid="wa-sheet" className="space-y-4">
        <p className="text-xs text-ink/60">{order.id} · +{order.queue?.whatsapp || order.whatsapp}{last ? ` · ${last}` : ""}</p>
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
        <div>
          <label className="label" htmlFor="wa-text">Preview pesan (boleh diedit)</label>
          <textarea id="wa-text" data-testid="wa-text" className="input min-h-72 font-mono text-[13px] leading-relaxed" value={text} onChange={(e) => setDrafts((d) => ({ ...d, [selected]: e.target.value }))} />
          <p className="mt-1 text-xs text-ink/55">{text.length} karakter</p>
        </div>
      </div>
    </Modal>
  );
}

function BulkSheet({ orders, templateId }: { orders: Order[]; templateId: WaTemplateId }) {
  const ctx = useWaContext();
  const logWa = useLogWa();
  const [sent, setSent] = useState<string[]>([]);
  return (
    <Modal open onClose={closeWaSheet} title={`Kabari customer · ${templateDef(templateId).label}`}>
      <div data-testid="wa-bulk" className="space-y-2">
        <p className="text-sm text-ink/70">Klik satu per satu, pesan sudah terisi untuk tiap customer.</p>
        <ul className="divide-y divide-ink/10">
          {orders.map((o) => {
            const done = sent.includes(o.id);
            return (
              <li key={o.id} className="flex items-center gap-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{o.customerName}</p>
                  <p className="text-xs text-ink/60">{o.id}</p>
                </div>
                <a
                  href={waUrl(renderOrderMessage(templateId, o, ctx), o.queue?.whatsapp || o.whatsapp)}
                  target="_blank"
                  rel="noreferrer"
                  className={cn("btn-sm min-h-11", done ? "btn-ghost" : "btn-primary !bg-green")}
                  onClick={() => {
                    logWa(o.id, templateId);
                    setSent((s) => [...s, o.id]);
                  }}
                >
                  {done ? <Check className="size-4" /> : <MessageCircle className="size-4" />} {done ? "Terkirim" : "Buka WA"}
                </a>
              </li>
            );
          })}
        </ul>
        <button type="button" className="text-xs font-semibold underline" onClick={() => { const first = orders.find((o) => !sent.includes(o.id)); if (first) openWaSheet({ orderIds: [first.id], templateId }); }}>
          Edit pesan satu customer dulu
        </button>
      </div>
    </Modal>
  );
}
