"use client";

import { PrivateImage } from "@/components/admin/private-image";
import { useEffect, useState } from "react";
import { BadgeCheck, Copy, ExternalLink, Eye, EyeOff, ImageIcon, Link2, MessageSquareReply, RefreshCw, Send, XCircle } from "lucide-react";
import { Modal, PageHeader, StatCard } from "@/components/admin/admin-shell";
import { NumberInput } from "@/components/number-input";
import { numberError } from "@/lib/number-input";
import { Stars } from "@/components/shop/review-bits";
import { EmptyState } from "@/components/ui";
import { ApiError, apiFetch, errorMessage } from "@/lib/api";
import { useAdminInvites, useAdminReviewMeta, useAdminReviews, type ReviewMeta } from "@/lib/data/growth-admin";
import { useReviewStats } from "@/lib/data/reviews";
import { cn, formatDateTime } from "@/lib/format";
import { averageRating, HIDE_REASON_LABEL, INVITE_BULK_MAX, INVITE_DEFAULT_DAYS, INVITE_STATUS_LABEL, inviteMessage, REVIEW_BADGE, REVIEW_STATUS_LABEL } from "@/lib/reviews";
import { useStore } from "@/lib/store";
import type { Review, ReviewHideReason, ReviewInviteStatus, ReviewStatus } from "@/lib/types";

type FreshLink = { id: string; label: string; url: string };

function shareWa(url: string) {
  return `https://wa.me/?text=${encodeURIComponent(inviteMessage(url))}`;
}

function copy(text: string, notify: (m: string) => void, done = "Link disalin") {
  navigator.clipboard.writeText(text).then(
    () => notify(done),
    () => notify("Gagal menyalin. Salin manual ya."),
  );
}

function HideModal({ review, onClose }: { review: Review; onClose: () => void }) {
  const { notify } = useStore();
  const [reason, setReason] = useState<ReviewHideReason | "">("");
  const submit = async () => {
    try {
      await apiFetch(`/api/admin/reviews/${encodeURIComponent(review.id)}`, "POST", { action: "hide", reason });
      notify("Ulasan disembunyikan");
      onClose();
    } catch (err) {
      notify(errorMessage(err, "Gagal menyembunyikan"));
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Sembunyikan ulasan"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" disabled={!reason} onClick={submit}>Sembunyikan</button>
        </div>
      }
    >
      <p className="label">Alasan</p>
      <div className="grid gap-2 sm:grid-cols-2">
        {(Object.keys(HIDE_REASON_LABEL) as ReviewHideReason[]).map((r) => (
          <button key={r} type="button" aria-pressed={reason === r} onClick={() => setReason(r)} className={cn("min-h-11 rounded-lg border-2 border-ink px-3 text-sm font-bold", reason === r ? "bg-pink" : "bg-paper hover:bg-pink-soft")}>
            {HIDE_REASON_LABEL[r]}
          </button>
        ))}
      </div>
    </Modal>
  );
}

function ReplyModal({ review, onClose }: { review: Review; onClose: () => void }) {
  const { notify } = useStore();
  const [text, setText] = useState(review.reply?.text ?? "");
  const submit = async () => {
    try {
      await apiFetch(`/api/admin/reviews/${encodeURIComponent(review.id)}`, "POST", { action: "reply", reply: text });
      notify(text.trim() ? "Balasan disimpan" : "Balasan dihapus");
      onClose();
    } catch (err) {
      notify(errorMessage(err, "Gagal menyimpan balasan"));
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="Balasan Shop and Bite"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onClose}>Batal</button>
          <button type="button" className="btn-primary btn-sm min-h-11" onClick={submit}>Simpan balasan</button>
        </div>
      }
    >
      <blockquote className="rounded-lg border-2 border-dashed border-ink bg-cream p-3 text-sm">{review.text}</blockquote>
      <label htmlFor="reply-text" className="label mt-4">Balasan (kosongin buat hapus)</label>
      <textarea id="reply-text" rows={4} maxLength={500} className="input py-3" value={text} onChange={(e) => setText(e.target.value)} />
    </Modal>
  );
}

function ReviewRow({ review, meta, onHide, onReply }: { review: Review; meta?: ReviewMeta; onHide: () => void; onReply: () => void }) {
  const { notify } = useStore();
  const [showPhoto, setShowPhoto] = useState(review.status === "pending");
  const publish = async () => {
    try {
      await apiFetch(`/api/admin/reviews/${encodeURIComponent(review.id)}`, "POST", { action: "publish" });
      notify("Ulasan dipublish");
    } catch (err) {
      notify(errorMessage(err, "Gagal publish"));
    }
  };
  return (
    <div className="panel p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-display text-lg font-bold">{review.displayName}</p>
            <Stars value={review.rating} />
            <span className={cn("rounded-full border-2 border-ink px-2 py-0.5 text-xs font-bold", review.status === "published" ? "bg-green" : review.status === "hidden" ? "bg-ink/10" : "bg-yellow")}>{REVIEW_STATUS_LABEL[review.status]}</span>
          </div>
          <p className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-pink-deep"><BadgeCheck className="size-3.5" /> {REVIEW_BADGE[review.source]}</p>
          <p className="mt-0.5 text-xs text-ink/55">
            {formatDateTime(review.createdAt)}
            {meta?.fullName ? ` · ${meta.fullName}` : ""}
            {meta?.orderId ? ` · ${meta.orderId}` : ""}
            {review.favoriteRestaurantName ? ` · favorit ${review.favoriteRestaurantName}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {review.status !== "published" && <button type="button" className="btn-primary btn-sm min-h-11" onClick={publish}><Eye className="size-4" /> Publish</button>}
          {review.status !== "hidden" && <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onHide}><EyeOff className="size-4" /> Sembunyikan</button>}
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={onReply}><MessageSquareReply className="size-4" /> Balas</button>
        </div>
      </div>
      <p className="mt-3 text-sm whitespace-pre-line">{review.text}</p>
      {review.hiddenReason && <p className="mt-2 text-xs font-semibold text-red-700">Disembunyikan: {HIDE_REASON_LABEL[review.hiddenReason]}</p>}
      {review.reply && <p className="mt-2 rounded-lg bg-cream px-3 py-2 text-sm"><strong>Balasan:</strong> {review.reply.text}</p>}
      {review.hasPhoto && (
        showPhoto ? (
          <div className="mt-2 max-w-xs"><PrivateImage path={`/api/admin/reviews/${encodeURIComponent(review.id)}`} alt={`Foto ulasan ${review.displayName}`} testId="review-photo" className="aspect-[4/3] w-full" /></div>
        ) : (
          <button type="button" className="mt-2 inline-flex min-h-11 items-center gap-1 text-sm font-bold underline underline-offset-4" onClick={() => setShowPhoto(true)}><ImageIcon className="size-4" /> Lihat foto</button>
        )
      )}
    </div>
  );
}

type SiteState = { ok: true; base: string; source: string } | { ok: false; base: string | null; reason: string };
type RowNote = { tone: "ok" | "error"; text: string };
type BulkAction = "revoke-all" | "reissue-legacy";
type ServerLink = { id: string; label: string; url: string; replaced?: string };

const BULK_COPY: Record<BulkAction, { title: string; body: (n: number) => string; confirm: string }> = {
  "revoke-all": {
    title: "Cabut semua link yang belum dipakai?",
    body: (n) => `${n} link yang belum dipakai bakal dicabut. Pelanggan yang membuka link itu bakal lihat "Link ulasan ini udah dicabut admin." Link yang udah dipakai gak berubah.`,
    confirm: "Ya, cabut semua",
  },
  "reissue-legacy": {
    title: "Buat ulang semua link format lama?",
    body: (n) => `${n} link format lama dicabut dan diganti link baru dengan label yang sama. Link baru muncul di bagian "Link baru" dan harus dikirim ulang ke pelanggan.`,
    confirm: "Ya, buat ulang",
  },
};

function FreshItem({ link, status, busy, onRevoke }: { link: FreshLink; status: ReviewInviteStatus | undefined; busy: boolean; onRevoke: () => void }) {
  const { notify } = useStore();
  return (
    <li data-testid="fresh-link" className="grid gap-2 py-3">
      <p className="text-sm font-semibold">{link.label}</p>
      <p data-testid="invite-url" className="rounded-md border-2 border-ink/20 bg-paper px-2 py-1.5 font-mono text-xs break-all select-all">{link.url}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => copy(link.url, notify)}><Copy className="size-4" /> Salin link</button>
        <a href={shareWa(link.url)} target="_blank" rel="noreferrer" className="btn-primary btn-sm min-h-11 !bg-green"><Send className="size-4" /> Kirim via WhatsApp</a>
        <a href={link.url} target="_blank" rel="noreferrer" className="btn-ghost btn-sm min-h-11"><ExternalLink className="size-4" /> Tes buka link</a>
        {status === "revoked" ? (
          <span className="rounded-full border-2 border-ink bg-ink/10 px-2 py-0.5 text-xs font-bold">{INVITE_STATUS_LABEL.revoked}</span>
        ) : (
          <button type="button" disabled={busy} className="btn-ghost btn-sm min-h-11 hover:!bg-red-100" onClick={onRevoke} aria-label={`Cabut ${link.label}`}><XCircle className="size-4" /> Cabut</button>
        )}
      </div>
    </li>
  );
}

function InvitesPanel() {
  const { admin, notify } = useStore();
  const { list: invites, error: invitesError } = useAdminInvites(admin);
  const [label, setLabel] = useState("");
  const [count, setCount] = useState<number | null>(1);
  const [days, setDays] = useState<number | null>(INVITE_DEFAULT_DAYS);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<FreshLink[]>([]);
  const [filter, setFilter] = useState<ReviewInviteStatus | "all">("all");
  const [site, setSite] = useState<SiteState | null>(null);
  const [overrides, setOverrides] = useState<Record<string, ReviewInviteStatus>>({});
  const [notes, setNotes] = useState<Record<string, RowNote>>({});
  const [pending, setPending] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<BulkAction | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  useEffect(() => {
    if (!admin) return;
    let alive = true;
    apiFetch<{ site: SiteState }>("/api/admin/review-invites", "GET")
      .then((res) => alive && setSite(res.site))
      .catch((err) => alive && setSite({ ok: false, base: null, reason: errorMessage(err, "Gagal ngecek alamat situs.") }));
    return () => {
      alive = false;
    };
  }, [admin]);

  const blocked = site !== null && !site.ok;
  const note = (id: string, value: RowNote) => setNotes((s) => ({ ...s, [id]: value }));
  const mark = (ids: string[], status: ReviewInviteStatus) => setOverrides((o) => ({ ...o, ...Object.fromEntries(ids.map((id) => [id, status])) }));
  const addFresh = (links: ServerLink[]) => setFresh((f) => [...links.map((l) => ({ id: l.id, label: l.label, url: l.url })), ...f]);

  const create = async (ev: React.FormEvent) => {
    ev.preventDefault();
    const invalid = numberError(count, { min: 1, max: INVITE_BULK_MAX }) ?? numberError(days, { min: 1, max: 365 });
    if (invalid) return notify(`Cek jumlah dan masa berlaku: ${invalid}`);
    setBusy(true);
    try {
      const res = await apiFetch<{ links: ServerLink[] }>("/api/admin/review-invites", "POST", { action: "create", label, count, days });
      addFresh(res.links);
      setLabel("");
      notify(`${res.links.length} link dibuat`);
    } catch (err) {
      notify(errorMessage(err, "Gagal bikin link"));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (id: string, itemLabel: string) => {
    setPending(id);
    try {
      const res = await apiFetch<{ already?: boolean }>("/api/admin/review-invites", "POST", { action: "revoke", id });
      mark([id], "revoked");
      note(id, { tone: "ok", text: res.already ? "Link ini memang udah dicabut." : "Berhasil dicabut. Pelanggan yang buka link ini bakal lihat link dicabut." });
      notify(`Link ${itemLabel} dicabut`);
    } catch (err) {
      const message = errorMessage(err, "Gagal mencabut link.");
      if (err instanceof ApiError && err.status === 409) mark([id], "used");
      note(id, { tone: "error", text: message });
      notify(message);
    } finally {
      setPending(null);
    }
  };

  const reissue = async (id: string, itemLabel: string) => {
    setPending(id);
    try {
      const res = await apiFetch<{ links: ServerLink[] }>("/api/admin/review-invites", "POST", { action: "reissue", id });
      mark([id], "revoked");
      addFresh(res.links);
      note(id, { tone: "ok", text: "Link lama dicabut. Link baru ada di bagian Link baru, salin atau kirim ulang ke pelanggan." });
      notify(`Link baru untuk ${itemLabel} siap dikirim`);
    } catch (err) {
      const message = errorMessage(err, "Gagal membuat ulang link.");
      note(id, { tone: "error", text: message });
      notify(message);
    } finally {
      setPending(null);
    }
  };

  const merged = (invites ?? []).map((i) => {
    const o = overrides[i.id];
    return o && i.status !== "used" && i.status !== o ? { ...i, status: o } : i;
  });
  const activeIds = merged.filter((i) => i.status === "active").map((i) => i.id);
  const legacyIds = merged.filter((i) => i.legacy && (i.status === "active" || i.status === "expired")).map((i) => i.id);
  const list = [...merged].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).filter((i) => filter === "all" || i.status === filter);
  const freshById = new Map(fresh.map((f) => [f.id, f]));
  const statusOf = (id: string) => merged.find((i) => i.id === id)?.status ?? overrides[id];

  const runBulk = async (action: BulkAction) => {
    setBulkBusy(true);
    try {
      if (action === "revoke-all") {
        const res = await apiFetch<{ revoked: number }>("/api/admin/review-invites", "POST", { action });
        mark(activeIds, "revoked");
        notify(`${res.revoked} link dicabut`);
      } else {
        const res = await apiFetch<{ links: ServerLink[]; remaining: number }>("/api/admin/review-invites", "POST", { action });
        mark(res.links.map((l) => l.replaced).filter((x): x is string => !!x), "revoked");
        addFresh(res.links);
        notify(res.remaining > 0 ? `${res.links.length} link baru dibuat, masih ada ${res.remaining} link format lama. Klik lagi buat lanjut.` : `${res.links.length} link baru dibuat. Kirim ulang ke pelanggan ya.`);
      }
      setConfirm(null);
    } catch (err) {
      notify(errorMessage(err, "Aksi massal gagal."));
    } finally {
      setBulkBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {blocked && (
        <p role="alert" data-testid="invite-base-warning" className="rounded-lg border-2 border-ink bg-red-100 p-4 text-sm font-semibold">{site.reason}</p>
      )}
      <form onSubmit={create} className="panel grid gap-3 p-5 sm:grid-cols-[1fr_120px_140px_auto] sm:items-end">
        <div>
          <label htmlFor="inv-label" className="label">Label</label>
          <input id="inv-label" className="input" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={80} placeholder="Contoh: Kak Rina (langganan)" />
        </div>
        <div>
          <label htmlFor="inv-count" className="label">Jumlah</label>
          <NumberInput id="inv-count" min={1} max={INVITE_BULK_MAX} value={count} onValueChange={setCount} />
        </div>
        <div>
          <label htmlFor="inv-days" className="label">Berlaku (hari)</label>
          <NumberInput id="inv-days" min={1} max={365} value={days} onValueChange={setDays} />
        </div>
        <button type="submit" disabled={busy || blocked} className="btn-primary min-h-12"><Link2 className="size-4" /> Bikin link</button>
        {site?.ok && <p data-testid="invite-base" className="text-xs text-ink/60 sm:col-span-4">Link dibuat dengan alamat <strong>{site.base}/u/…</strong></p>}
      </form>

      {fresh.length > 0 && (
        <section className="panel border-pink-deep p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold">Link baru</h2>
            {fresh.length > 1 && (
              <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => copy(fresh.map((f) => `${f.label}:\n${f.url}\n`).join("\n"), notify, "Semua link disalin")}>
                <Copy className="size-4" /> Salin semua
              </button>
            )}
          </div>
          <p className="mt-1 text-xs font-semibold text-red-700">Link cuma bisa disalin sekarang. Yang disimpan di server cuma hash-nya, jadi kalau halaman ditutup link-nya gak bisa ditampilin lagi. Klik Tes buka link dulu sebelum mengirim.</p>
          <ul className="mt-2 divide-y divide-ink/15">
            {fresh.map((f) => (
              <FreshItem key={f.id} link={f} status={statusOf(f.id)} busy={pending === f.id} onRevoke={() => revoke(f.id, f.label)} />
            ))}
          </ul>
        </section>
      )}

      <section>
        <div className="mb-3 flex flex-wrap gap-2">
          <button type="button" data-testid="revoke-all" disabled={!activeIds.length || bulkBusy} className="btn-ghost btn-sm min-h-11 hover:!bg-red-100" onClick={() => setConfirm("revoke-all")}><XCircle className="size-4" /> Cabut semua yang belum dipakai ({activeIds.length})</button>
          <button type="button" data-testid="reissue-legacy" disabled={!legacyIds.length || bulkBusy || blocked} className="btn-ghost btn-sm min-h-11" onClick={() => setConfirm("reissue-legacy")}><RefreshCw className="size-4" /> Buat ulang semua link format lama ({legacyIds.length})</button>
        </div>
        <div className="no-scrollbar flex gap-2 overflow-x-auto">
          {(["all", "active", "used", "expired", "revoked"] as const).map((f) => (
            <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("min-h-11 shrink-0 rounded-full border-2 border-ink px-4 text-sm font-bold", filter === f ? "bg-pink" : "bg-paper hover:bg-pink-soft")}>
              {f === "all" ? "Semua" : INVITE_STATUS_LABEL[f]} <span className="opacity-60">{f === "all" ? merged.length : merged.filter((i) => i.status === f).length}</span>
            </button>
          ))}
        </div>
        <ul className="panel mt-4 divide-y divide-ink/15">
          {invitesError && <li role="alert" data-testid="invites-error" className="p-4 text-sm font-semibold text-red-700">Daftar link gagal dimuat: {invitesError}</li>}
          {!invitesError && invites === null && <li className="p-4 text-sm text-ink/55">Memuat link…</li>}
          {!invitesError && invites !== null && list.length === 0 && <li className="p-4 text-sm text-ink/55">Belum ada link.</li>}
          {list.map((i) => {
            const f = freshById.get(i.id);
            const n = notes[i.id];
            return (
              <li key={i.id} data-testid="invite-row" data-id={i.id} data-status={i.status} data-legacy={i.legacy ? "1" : "0"} className="flex flex-wrap items-center gap-3 p-4">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold">
                    {i.label}
                    {i.legacy && <span data-testid="invite-legacy" className="ml-2 rounded-full border-2 border-ink bg-yellow/60 px-2 py-0.5 text-[11px] font-bold">Format lama</span>}
                  </p>
                  <p className="text-xs text-ink/55">Dibuat {formatDateTime(i.createdAt)} · berlaku sampai {formatDateTime(i.expiresAt)}{i.usedAt ? ` · dipakai ${formatDateTime(i.usedAt)}` : ""}</p>
                </div>
                <span className={cn("rounded-full border-2 border-ink px-2 py-0.5 text-xs font-bold", i.status === "active" ? "bg-yellow" : i.status === "used" ? "bg-green" : "bg-ink/10")}>{INVITE_STATUS_LABEL[i.status]}</span>
                {f && i.status === "active" && (
                  <>
                    <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => copy(f.url, notify)} aria-label={`Salin link ${i.label}`}><Copy className="size-4" /></button>
                    <a href={shareWa(f.url)} target="_blank" rel="noreferrer" className="btn-ghost btn-sm min-h-11" aria-label={`Kirim ${i.label} via WhatsApp`}><Send className="size-4" /></a>
                  </>
                )}
                {i.legacy && (i.status === "active" || i.status === "expired") && (
                  <button type="button" disabled={pending === i.id || blocked} className="btn-ghost btn-sm min-h-11" onClick={() => reissue(i.id, i.label)}><RefreshCw className="size-4" /> Buat ulang link</button>
                )}
                {i.status === "active" && (
                  <button type="button" disabled={pending === i.id} className="btn-ghost btn-sm min-h-11 hover:!bg-red-100" onClick={() => revoke(i.id, i.label)}><XCircle className="size-4" /> Cabut</button>
                )}
                {n && (
                  <p role={n.tone === "error" ? "alert" : "status"} data-testid="invite-note" className={cn("w-full text-xs font-semibold", n.tone === "error" ? "text-red-700" : "text-green-800")}>{n.text}</p>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <Modal
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        title={confirm ? BULK_COPY[confirm].title : ""}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setConfirm(null)}>Batal</button>
            <button type="button" className="btn-primary btn-sm min-h-11" disabled={bulkBusy} onClick={() => confirm && runBulk(confirm)}>{bulkBusy ? "Memproses…" : confirm ? BULK_COPY[confirm].confirm : ""}</button>
          </div>
        }
      >
        <p className="text-sm">{confirm ? BULK_COPY[confirm].body(confirm === "revoke-all" ? activeIds.length : legacyIds.length) : ""}</p>
      </Modal>
    </div>
  );
}

export function ReviewsManager() {
  const { admin } = useStore();
  const reviews = useAdminReviews(admin);
  const metas = useAdminReviewMeta(admin);
  const stats = useReviewStats();
  const [tab, setTab] = useState<"reviews" | "invites">("reviews");
  const [filter, setFilter] = useState<ReviewStatus>("pending");
  const [hiding, setHiding] = useState<Review | null>(null);
  const [replying, setReplying] = useState<Review | null>(null);
  const metaById = new Map((metas ?? []).map((m) => [m.id, m]));
  const all = [...(reviews ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const shown = all.filter((r) => r.status === filter);

  return (
    <>
      <PageHeader kicker="Komunitas" title="Ulasan" />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-3">
        <StatCard label="Rata-rata" value={stats ? averageRating(stats).toFixed(1) : "-"} hint={`${stats?.count ?? 0} ulasan dipublish`} tone="pink" />
        <StatCard label="Menunggu" value={String(all.filter((r) => r.status === "pending").length)} hint="perlu dimoderasi" tone="yellow" />
        <StatCard label="Disembunyikan" value={String(all.filter((r) => r.status === "hidden").length)} hint="gak tampil publik" />
      </div>
      <div className="mt-6 flex gap-2">
        {(["reviews", "invites"] as const).map((t) => (
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)} className={cn("min-h-11 rounded-lg border-2 border-ink px-4 text-sm font-bold", tab === t ? "bg-ink text-cream" : "bg-paper hover:bg-pink-soft")}>
            {t === "reviews" ? "Moderasi" : "Link undangan"}
          </button>
        ))}
      </div>
      <div className="mt-6">
        {tab === "invites" ? (
          <InvitesPanel />
        ) : (
          <>
            <div className="no-scrollbar flex gap-2 overflow-x-auto">
              {(["pending", "published", "hidden"] as const).map((f) => (
                <button key={f} type="button" aria-pressed={filter === f} onClick={() => setFilter(f)} className={cn("min-h-11 shrink-0 rounded-full border-2 border-ink px-4 text-sm font-bold", filter === f ? "bg-pink" : "bg-paper hover:bg-pink-soft")}>
                  {REVIEW_STATUS_LABEL[f]} <span className="opacity-60">{all.filter((r) => r.status === f).length}</span>
                </button>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink/55">Admin cuma bisa publish, sembunyiin, atau balas. Isi dan rating ulasan gak bisa diubah.</p>
            <div className="mt-4 space-y-3">
              {reviews === null ? (
                <p className="text-sm text-ink/60">Memuat ulasan...</p>
              ) : shown.length === 0 ? (
                <EmptyState title="Kosong" body="Gak ada ulasan di kategori ini." />
              ) : (
                shown.map((r) => <ReviewRow key={r.id} review={r} meta={metaById.get(r.id)} onHide={() => setHiding(r)} onReply={() => setReplying(r)} />)
              )}
            </div>
          </>
        )}
      </div>
      {hiding && <HideModal review={hiding} onClose={() => setHiding(null)} />}
      {replying && <ReplyModal review={replying} onClose={() => setReplying(null)} />}
    </>
  );
}
