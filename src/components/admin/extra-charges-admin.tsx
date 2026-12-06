"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ExternalLink, Loader2, RefreshCw, Upload, X } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { errorMessage } from "@/lib/api";
import { CHARGE_STATUS_LABEL, chargesOf, chargeTotals } from "@/lib/price-adjust";
import { MAX_CHARGE_UPLOADS } from "@/lib/extra-charges";
import { cn, formatDateTime, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { ExtraCharge, Order, ProofCheckStatus } from "@/lib/types";

const CHECK_LABEL: Record<ProofCheckStatus, string> = {
  match: "✅ Cocok",
  mismatch: "⚠️ Perlu dicek",
  needs_review: "⚠️ Perlu dicek",
  unreadable: "❌ Gak kebaca",
  duplicate: "🔁 Duplikat",
};

const STATUS_STYLE: Record<ExtraCharge["status"], string> = {
  unpaid: "bg-yellow",
  submitted: "bg-pink-soft",
  paid: "bg-green/40",
  waived: "bg-cream",
};

function ChargeProofImage({ orderId, charge }: { orderId: string; charge: ExtraCharge }) {
  const { getChargeProofUrl } = useStore();
  const [state, setState] = useState<{ url?: string; error?: string }>({});
  const key = charge.proof?.key;

  useEffect(() => {
    if (!key) return;
    let alive = true;
    getChargeProofUrl(orderId, charge.id)
      .then((url) => alive && setState({ url }))
      .catch((err) => alive && setState({ error: errorMessage(err, "Gagal memuat bukti") }));
    return () => {
      alive = false;
    };
  }, [orderId, charge.id, key, getChargeProofUrl]);

  if (!key) return <p className="text-sm text-ink/60">Belum ada file bukti.</p>;
  if (!state.url) {
    return (
      <div className="grid aspect-[4/3] place-items-center rounded-md border-2 border-dashed border-ink bg-cream text-center text-sm">
        {state.error ? <p className="px-4 font-semibold text-red-700">{state.error}</p> : <Loader2 className="size-6 animate-spin" />}
      </div>
    );
  }
  return (
    <div>
      <a href={state.url} target="_blank" rel="noreferrer" className="block">
        <FoodImage src={state.url} alt={`Bukti kekurangan bayar ${orderId}`} label="" className="aspect-[4/3] w-full rounded-md border-2 border-ink bg-cream" />
      </a>
      <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-ink/60">
        Diupload {formatDateTime(charge.proof!.uploadedAt)}{charge.proof!.uploadedBy === "admin" ? " oleh admin" : ""}
        <a href={state.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold underline underline-offset-4">
          <ExternalLink className="size-3" /> Buka
        </a>
      </p>
    </div>
  );
}

function ChargeCard({ order, charge }: { order: Order; charge: ExtraCharge }) {
  const { recheckCharge, reviewCharge, adminUploadChargeProof, adminOrderAction, notify } = useStore();
  const [busy, setBusy] = useState<string | null>(null);
  const [mode, setMode] = useState<"reject" | "waive" | null>(null);
  const [text, setText] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const open = charge.status === "unpaid" || charge.status === "submitted";
  const closedOrder = order.status === "cancelled";

  const act = async (key: string, fn: () => Promise<string | void>) => {
    setBusy(key);
    try {
      const msg = await fn();
      if (msg) notify(msg);
      setMode(null);
      setText("");
    } catch (err) {
      notify(errorMessage(err, "Gagal, coba lagi ya"));
    } finally {
      setBusy(null);
    }
  };

  const upload = (file: File) =>
    act("upload", async () => {
      const status = await adminUploadChargeProof(order.id, charge.id, file);
      return status ? `Bukti diupload · pra-cek: ${status}` : "Bukti diupload";
    });

  return (
    <div className="rounded-md border-2 border-ink bg-paper p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-display text-lg font-bold tabular-nums">{rupiah(charge.amount)}</p>
          <p className="text-xs text-ink/70">{charge.reason}</p>
        </div>
        <div className="flex flex-wrap gap-1">
          <span className={cn("inline-flex rounded-full border-2 border-ink px-2 py-0.5 text-[11px] font-bold whitespace-nowrap", STATUS_STYLE[charge.status])}>{CHARGE_STATUS_LABEL[charge.status]}</span>
          {charge.check && <span className="inline-flex rounded-full border-2 border-ink bg-paper px-2 py-0.5 text-[11px] font-bold whitespace-nowrap">{CHECK_LABEL[charge.check.status]}</span>}
        </div>
      </div>
      {charge.proof && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <ChargeProofImage orderId={order.id} charge={charge} />
          {charge.check && charge.check.reasons.length > 0 && (
            <ul className="space-y-1">
              {charge.check.reasons.map((r) => (
                <li key={r} className="rounded-md bg-cream px-2 py-1 text-xs font-medium">{r}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      {charge.rejection && charge.status === "unpaid" && <p className="mt-2 text-xs font-semibold text-red-700">Bukti terakhir ditolak: {charge.rejection.reason}</p>}
      {charge.status === "waived" && <p className="mt-2 text-xs text-ink/70">Dibebaskan{charge.decidedBy ? ` oleh ${charge.decidedBy}` : ""}{charge.note ? ` · ${charge.note}` : ""}</p>}
      {charge.status === "paid" && charge.decidedBy && <p className="mt-2 text-[11px] text-ink/55">Diverifikasi {charge.decidedBy}{charge.decidedAt ? ` · ${formatDateTime(charge.decidedAt)}` : ""}</p>}
      {open && !closedOrder && (
        <>
          <div className="mt-3 flex flex-wrap gap-2">
            {charge.status === "submitted" && (
              <>
                <button type="button" disabled={!!busy} className="btn-primary btn-sm min-h-11 !bg-green-deep" onClick={() => act("approve", async () => { await reviewCharge(order.id, charge.id, "approve"); return "Kekurangan bayar ditandai lunas"; })}>
                  {busy === "approve" ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Setujui
                </button>
                <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-11" onClick={() => setMode(mode === "reject" ? null : "reject")}>
                  <X className="size-4" /> Tolak
                </button>
                <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-11" onClick={() => act("recheck", async () => `Pra-cek: ${await recheckCharge(order.id, charge.id)}`)}>
                  {busy === "recheck" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Cek ulang
                </button>
              </>
            )}
            <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-11" onClick={() => fileRef.current?.click()}>
              {busy === "upload" ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} Upload bukti dari WA
            </button>
            <button type="button" disabled={!!busy} className="btn-ghost btn-sm min-h-11" onClick={() => setMode(mode === "waive" ? null : "waive")}>
              Bebaskan
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) upload(file);
              }}
            />
          </div>
          <p className="mt-2 text-[11px] text-ink/55">Customer udah upload {charge.uploads ?? 0}/{MAX_CHARGE_UPLOADS} kali.</p>
          {mode && (
            <div className="mt-3 space-y-2">
              <label htmlFor={`charge-${charge.id}-${mode}`} className="label">{mode === "reject" ? "Alasan penolakan (dilihat customer)" : "Catatan kenapa dibebaskan"}</label>
              <textarea id={`charge-${charge.id}-${mode}`} rows={2} maxLength={mode === "reject" ? 200 : 300} className="input py-2" value={text} onChange={(e) => setText(e.target.value)} />
              <button
                type="button"
                disabled={!!busy || text.trim().length < 3}
                className="btn-dark btn-sm min-h-11"
                onClick={() =>
                  mode === "reject"
                    ? act("reject", async () => { await reviewCharge(order.id, charge.id, "reject", text.trim()); return "Bukti kekurangan bayar ditolak"; })
                    : act("waive", async () => { await adminOrderAction(order.id, { action: "waive-extra-charge", chargeId: charge.id, note: text.trim() }); return "Tagihan dibebaskan"; })
                }
              >
                {(busy === "reject" || busy === "waive") && <Loader2 className="size-4 animate-spin" />} {mode === "reject" ? "Kirim penolakan" : "Bebaskan tagihan"}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function ExtraChargesSection({ order }: { order: Order }) {
  const charges = chargesOf(order);
  if (!charges.length) return null;
  const t = chargeTotals(order);
  return (
    <section className={cn("rounded-lg border-2 border-ink p-4", t.outstanding > 0 ? "bg-yellow/40" : "bg-green/15")}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="kicker text-[10px] text-pink-deep">Kekurangan bayar</p>
        <p className="text-xs font-semibold">{t.outstanding > 0 ? `Belum lunas ${rupiah(t.outstanding)}` : "Semua beres"}</p>
      </div>
      <div className="mt-2 space-y-2">
        {charges.map((c) => (
          <ChargeCard key={c.id} order={order} charge={c} />
        ))}
      </div>
    </section>
  );
}
