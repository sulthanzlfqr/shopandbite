"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowUpRight, Heart, Loader2, Send } from "lucide-react";
import { InstagramIcon } from "@/components/brand";
import { EmptyState } from "@/components/ui";
import { apiFetch, ApiError, errorMessage } from "@/lib/api";
import { instagramUrl } from "@/lib/config";
import { useMyVotes, type RequestRow } from "@/lib/data/requests";
import { cn } from "@/lib/format";
import { REQUEST_STATUS_LABEL, sortRequests, VOTABLE_STATUSES } from "@/lib/requests";
import { useStore } from "@/lib/store";
import type { RequestStatus } from "@/lib/types";

const STATUS_TONE: Record<RequestStatus, string> = {
  review: "bg-cream",
  published: "bg-paper",
  planned: "bg-yellow",
  added: "bg-green text-ink",
  rejected: "bg-ink/10 text-ink/60",
};

function RequestForm({ onDuplicate }: { onDuplicate: (id: string) => void }) {
  const { customer, notify } = useStore();
  const [form, setForm] = useState({ name: "", instagram: "", menu: "", reason: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string; slug?: string } | null>(null);

  if (!customer) {
    return (
      <div className="rounded-xl border-2 border-ink bg-paper p-5 text-center">
        <p className="font-display text-lg font-bold">Masuk dulu buat request resto</p>
        <p className="mt-1 text-sm text-ink/65">Biar kami bisa cegah spam dan kamu bisa ikut vote.</p>
        <Link href="/login?next=/request" className="btn-primary mt-4">Masuk dengan Google</Link>
      </div>
    );
  }

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await apiFetch("/api/requests", "POST", form);
      setForm({ name: "", instagram: "", menu: "", reason: "" });
      setMessage({ tone: "ok", text: "Request terkirim! Admin bakal review dulu sebelum dibuka buat vote." });
      notify("Request resto terkirim");
    } catch (err) {
      const text = errorMessage(err, "Gagal kirim request. Coba lagi ya.");
      setMessage({ tone: "error", text });
      if (err instanceof ApiError && err.status === 409) {
        const dup = err.data.duplicateId;
        if (typeof dup === "string") onDuplicate(dup);
      }
    } finally {
      setBusy(false);
    }
  };

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));

  return (
    <form onSubmit={submit} className="space-y-4 rounded-xl border-2 border-ink bg-paper p-5 shadow-hard" noValidate>
      <div>
        <label htmlFor="rq-name" className="label">Nama resto</label>
        <input id="rq-name" className="input" value={form.name} onChange={set("name")} maxLength={80} placeholder="Contoh: Roti Macan" required />
      </div>
      <div>
        <label htmlFor="rq-ig" className="label">Username Instagram resto</label>
        <input id="rq-ig" className="input" value={form.instagram} onChange={set("instagram")} maxLength={80} placeholder="@namaresto" required />
      </div>
      <div>
        <label htmlFor="rq-menu" className="label">Menu yang diincar (opsional)</label>
        <input id="rq-menu" className="input" value={form.menu} onChange={set("menu")} maxLength={200} placeholder="Roti sobek keju, es kopi susu" />
      </div>
      <div>
        <label htmlFor="rq-reason" className="label">Kenapa harus masuk? (opsional)</label>
        <textarea id="rq-reason" rows={3} className="input py-3" value={form.reason} onChange={set("reason")} maxLength={300} placeholder="Ceritain dikit kenapa resto ini wajib dijastipin" />
      </div>
      {message && <p className={cn("text-sm font-medium", message.tone === "ok" ? "text-green-800" : "text-red-700")}>{message.text}</p>}
      <button type="submit" disabled={busy} className="btn-primary w-full">
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Kirim request
      </button>
      <p className="text-center text-xs text-ink/55">Maksimal 3 request per hari. Request baru dicek admin dulu sebelum tampil.</p>
    </form>
  );
}

function RequestCard({ row, voted, onVote, busy, highlight }: { row: RequestRow; voted: boolean; onVote: () => void; busy: boolean; highlight: boolean }) {
  const votable = VOTABLE_STATUSES.includes(row.status);
  return (
    <li id={`req-${row.id}`} className={cn("flex items-center gap-4 rounded-xl border-2 border-ink bg-paper p-4 transition", highlight && "shadow-hard-pink ring-4 ring-pink")}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-display text-lg font-bold">{row.name}</p>
          <span className={cn("rounded-full border-2 border-ink px-2 py-0.5 text-xs font-bold", STATUS_TONE[row.status])}>{REQUEST_STATUS_LABEL[row.status]}</span>
        </div>
        <a href={instagramUrl(row.instagram)} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-sm text-ink/70 hover:text-pink-deep">
          <InstagramIcon className="size-3.5" /> @{row.instagram}
        </a>
        {row.menu && <p className="mt-1 line-clamp-2 text-sm text-ink/65">Incaran: {row.menu}</p>}
        {row.status === "added" && row.restaurantSlug && (
          <Link href={`/restaurants/${row.restaurantSlug}`} className="mt-2 inline-flex items-center gap-1 text-sm font-bold underline underline-offset-4">
            Pesan sekarang <ArrowUpRight className="size-4" />
          </Link>
        )}
      </div>
      <button
        type="button"
        onClick={onVote}
        disabled={!votable || busy}
        aria-pressed={voted}
        aria-label={voted ? `Batalin vote ${row.name}` : `Vote ${row.name}`}
        className={cn("flex min-h-16 w-16 shrink-0 flex-col items-center justify-center rounded-lg border-2 border-ink font-display font-bold", voted ? "bg-pink shadow-hard-sm" : "bg-cream", votable ? "hover:bg-pink-soft" : "opacity-60")}
      >
        <Heart className={cn("size-5", voted && "fill-ink")} />
        <span className="tabular-nums">{row.voteCount}</span>
      </button>
    </li>
  );
}

export function RequestPage({ initial }: { initial: RequestRow[] }) {
  const { customer, notify } = useStore();
  const [counts, setCounts] = useState<Record<string, number>>({});
  const list = useMemo(() => initial.map((r) => (counts[r.id] === undefined ? r : { ...r, voteCount: counts[r.id] })), [initial, counts]);
  const sorted = useMemo(() => sortRequests(list), [list]);
  const votes = useMyVotes(customer?.id ?? null);
  const [busy, setBusy] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<string | null>(null);

  const vote = async (row: RequestRow) => {
    if (!customer) {
      notify("Masuk dulu buat kasih vote ya");
      return;
    }
    setBusy(row.id);
    try {
      const res = await apiFetch<{ voted: boolean; voteCount: number }>(`/api/requests/${encodeURIComponent(row.id)}/vote`, "POST");
      votes.set(row.id, res.voted);
      setCounts((c) => ({ ...c, [row.id]: res.voteCount }));
    } catch (err) {
      notify(errorMessage(err, "Gagal nyimpen vote"));
    } finally {
      setBusy(null);
    }
  };

  const jump = (id: string) => {
    setHighlight(id);
    requestAnimationFrame(() => document.getElementById(`req-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  };

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <p className="kicker text-pink-deep">Request resto</p>
      <h1 className="display mt-1 text-5xl sm:text-6xl">Mau dijastipin dari mana lagi?</h1>
      <p className="mt-3 max-w-2xl text-ink/70">Request resto favoritmu, terus ajak temen buat vote. Yang paling banyak vote bakal kami prioritasin masuk batch berikutnya.</p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
        <section>
          <h2 className="font-display text-xl font-bold">Paling banyak diminta</h2>
          {sorted.length === 0 ? (
            <div className="mt-4"><EmptyState title="Belum ada request" body="Jadi yang pertama request resto yuk!" /></div>
          ) : (
            <ul className="mt-4 space-y-3">
              {sorted.map((row) => (
                <RequestCard key={row.id} row={row} voted={votes.voted(row.id)} busy={busy === row.id} onVote={() => vote(row)} highlight={highlight === row.id} />
              ))}
            </ul>
          )}
        </section>
        <aside className="lg:sticky lg:top-28 lg:self-start">
          <h2 className="mb-4 font-display text-xl font-bold">Request resto baru</h2>
          <RequestForm onDuplicate={jump} />
        </aside>
      </div>
    </div>
  );
}
