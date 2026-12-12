"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Check, Layers, ListChecks, MapPin, MessageCircle, Play, Printer, RotateCcw, ShoppingBasket, Ticket, X } from "lucide-react";
import { PageHeader } from "@/components/admin/admin-shell";
import { EmptyState } from "@/components/ui";
import { Wordmark } from "@/components/brand";
import { RestaurantNotesBox } from "@/components/order-restaurant-note";
import { cn, formatDay, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import { ORDER_TYPE_LABEL, shoppingPath } from "@/lib/dadakan";
import { useShoppingState } from "@/lib/data/shopping";
import { useNowIso } from "@/lib/use-mounted";
import { openWaSheet } from "@/lib/wa-sheet";
import {
  antriToday,
  combinedKey,
  combinedPath,
  filterGroups,
  HUB_STATUS_LABEL,
  hubOrders,
  hubProgress,
  hubSubtitle,
  hubTitle,
  listStores,
  parseHubParams,
  shoppingGroups,
  type HubFilter,
  type HubGroup,
  type HubType,
  type HubWhen,
} from "@/lib/shopping-hub";
import type { Order } from "@/lib/types";

const WHEN: { id: HubWhen; label: string }[] = [
  { id: "today", label: "Hari ini" },
  { id: "tomorrow", label: "Besok" },
  { id: "all", label: "Semua" },
];

const TYPES: { id: HubType | "all"; label: string }[] = [
  { id: "all", label: "Semua jenis" },
  { id: "batch", label: "Batch" },
  { id: "dadakan", label: "Dadakan" },
  { id: "prioritas", label: "Prioritas" },
];

function Chip({ active, onClick, children, testId }: { active: boolean; onClick: () => void; children: React.ReactNode; testId?: string }) {
  return (
    <button type="button" data-testid={testId} aria-pressed={active} onClick={onClick} className={cn("min-h-11 shrink-0 rounded-full border-2 border-ink px-4 text-sm font-bold", active ? "bg-ink text-cream" : "bg-paper")}>
      {children}
    </button>
  );
}

function HubCard({ group, orders, today, onList }: { group: HubGroup; orders: Order[]; today: string; onList: () => void }) {
  const own = useShoppingState(group.key);
  const combined = useShoppingState(group.date === today ? combinedKey(today) : "");
  const progress = hubProgress(group, orders, [own.state, combined.state]);
  const pct = progress.total ? Math.round((progress.done / progress.total) * 100) : 0;
  return (
    <section data-testid="hub-card" data-key={group.key} data-status={group.status} className={cn("panel overflow-hidden", group.type === "prioritas" && "ring-4 ring-pink-deep/40")}>
      <header className={cn("border-b-2 border-ink px-4 py-3", group.status === "shopping" ? "bg-yellow" : group.status === "done" ? "bg-green/30" : "bg-paper")}>
        <div className="flex flex-wrap items-center gap-2">
          <span className={cn("rounded-full border-2 border-ink px-2 py-0.5 text-[11px] font-bold", group.type === "prioritas" ? "bg-pink" : group.type === "dadakan" ? "bg-yellow" : "bg-cream")}>{ORDER_TYPE_LABEL[group.type]}</span>
          <span data-testid="hub-status" className="rounded-full border-2 border-ink bg-paper px-2 py-0.5 text-[11px] font-bold">{HUB_STATUS_LABEL[group.status]}</span>
        </div>
        <p className="mt-1.5 font-display text-lg leading-tight font-bold break-words">{hubTitle(group)}</p>
        <p data-testid="hub-subtitle" className="text-sm text-ink/70">{hubSubtitle(group)}</p>
        {group.earliestDeliverBy && (
          <p className="mt-2 inline-flex rounded-md border-2 border-ink bg-pink px-2 py-1 font-display text-xl leading-none font-black tabular-nums">antar ≤ {group.earliestDeliverBy.slice(11, 16)}</p>
        )}
      </header>
      <div className="space-y-3 px-4 py-3">
        <div>
          <div className="flex justify-between text-xs font-semibold">
            <span>Progress</span>
            <span data-testid="hub-progress" className="tabular-nums">{progress.done}/{progress.total} item</span>
          </div>
          <div className="mt-1 h-2.5 overflow-hidden rounded-full border-2 border-ink bg-paper">
            <div className="h-full bg-pink-deep transition-all" style={{ width: `${pct}%` }} />
          </div>
        </div>
        <Link href={shoppingPath(group.key)} data-testid="hub-open" className="btn-primary min-h-12 w-full">
          {group.status === "idle" ? <Play className="size-4" /> : <ShoppingBasket className="size-4" />} {group.status === "idle" ? "Mulai belanja" : "Buka mode belanja"}
        </Link>
        <div className="grid grid-cols-3 gap-2">
          <Link href={`/admin/print?batch=${encodeURIComponent(group.key)}`} className="btn-ghost btn-sm min-h-11 px-2 text-xs">
            <Printer className="size-4" /> Label
          </Link>
          <button type="button" data-testid="hub-notify" className="btn-ghost btn-sm min-h-11 px-2 text-xs" disabled={!group.paidIds.length} onClick={() => openWaSheet({ orderIds: group.paidIds })}>
            <MessageCircle className="size-4" /> Kabari
          </button>
          <button type="button" className="btn-ghost btn-sm min-h-11 px-2 text-xs" onClick={onList}>
            <ListChecks className="size-4" /> Daftar
          </button>
        </div>
      </div>
    </section>
  );
}

export default function ShoppingListPage() {
  const params = useSearchParams();
  const { batches, orders, checklist, toggleChecklist, resetChecklist } = useStore();
  const nowIso = useNowIso();
  const today = nowIso?.slice(0, 10) ?? "";
  const initial = parseHubParams(params);
  const [filter, setFilter] = useState<HubFilter>(initial.group ? { when: "all", type: "all" } : initial.filter);
  const [group, setGroup] = useState<string | null>(initial.group);

  const all = shoppingGroups(orders, batches);
  const picked = group ? all.find((g) => g.key === group) : undefined;
  const visible = picked ? [picked] : group ? [] : filterGroups(all, filter, today);
  const antri = today ? antriToday(orders, today) : 0;
  const todayGroups = all.filter((g) => g.date === today && g.paid > 0);

  const listOrders = hubOrders(orders, visible.map((g) => g.key));
  const groups = listStores(listOrders);
  const scope = picked ? picked.key : `hub-${filter.when}-${filter.type}-${today}`;
  const checked = checklist[scope] ?? [];
  const allKeys = groups.flatMap((g) => g.rows.map((r) => `${g.store}::${r.productId}`));
  const doneCount = allKeys.filter((k) => checked.includes(k)).length;
  const grandTotal = groups.reduce((s, g) => s + g.total, 0);
  const totalQty = groups.reduce((s, g) => s + g.rows.reduce((x, r) => x + r.qty, 0), 0);
  const listTitle = picked ? hubTitle(picked) : `${WHEN.find((w) => w.id === filter.when)?.label}${filter.type !== "all" ? ` · ${TYPES.find((t) => t.id === filter.type)?.label}` : ""}`;

  return (
    <>
      <PageHeader
        kicker="Pusat belanja"
        title="Shopping List"
        actions={
          <>
            {today && todayGroups.length > 0 && (
              <Link href={combinedPath(today)} data-testid="hub-combined" className="btn-primary btn-sm min-h-11">
                <Layers className="size-4" /> Gabungkan belanja hari ini
              </Link>
            )}
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => resetChecklist(scope)} disabled={doneCount === 0}>
              <RotateCcw className="size-4" /> Reset ceklis
            </button>
            <button type="button" className="btn-dark btn-sm min-h-11" onClick={() => window.print()} disabled={groups.length === 0}>
              <Printer className="size-4" /> Print
            </button>
          </>
        }
      />

      <div className="no-print">
        <Link href="/admin/antri" data-testid="hub-antri" className="mb-4 flex min-h-14 items-center justify-between gap-3 rounded-xl border-2 border-ink bg-paper px-4 py-3 text-sm font-semibold">
          <span className="flex items-center gap-2"><Ticket className="size-5" /> Antrian hari ini: {antri}</span>
          <span className="text-xs underline underline-offset-4">Buka Jasa Antri</span>
        </Link>

        {picked || group ? (
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <span className="rounded-full border-2 border-ink bg-yellow px-3 py-1.5 text-sm font-bold">{picked ? hubTitle(picked) : group}</span>
            <button type="button" data-testid="hub-clear-group" className="btn-ghost btn-sm min-h-11" onClick={() => { setGroup(null); setFilter({ when: "today", type: "all" }); }}>
              <X className="size-4" /> Lihat semua grup
            </button>
          </div>
        ) : (
          <div className="mb-4 space-y-2">
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {WHEN.map((w) => <Chip key={w.id} testId="hub-when" active={filter.when === w.id} onClick={() => setFilter((f) => ({ ...f, when: w.id }))}>{w.label}</Chip>)}
            </div>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
              {TYPES.map((t) => <Chip key={t.id} testId="hub-type" active={filter.type === t.id} onClick={() => setFilter((f) => ({ ...f, type: t.id }))}>{t.label}</Chip>)}
            </div>
          </div>
        )}

        {visible.length === 0 ? (
          <div className="mb-6">
            <EmptyState title="Belum ada grup belanja" body={filter.when === "today" ? "Gak ada batch, dadakan, atau prioritas yang dijadwalkan hari ini. Coba filter Besok atau Semua." : "Coba ganti filter."} />
          </div>
        ) : (
          <div className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {visible.map((g) => <HubCard key={g.key} group={g} orders={orders} today={today} onList={() => { setGroup(g.key); document.getElementById("hub-list")?.scrollIntoView({ behavior: "smooth" }); }} />)}
          </div>
        )}
      </div>

      <div className="mb-6 hidden print:block">
        <Wordmark className="text-2xl" />
        <p className="mt-2 font-display text-xl font-bold">Shopping list · {listTitle}</p>
        <p className="text-sm">{picked?.date && formatDay(picked.date)} · {listOrders.length} order paid · {totalQty} item · {rupiah(grandTotal)}</p>
      </div>

      <div id="hub-list" className="scroll-mt-4">
        <p className="kicker mb-3 text-pink-deep no-print">Daftar item · {listTitle}</p>
        {groups.length === 0 ? (
          <EmptyState title="Belum ada yang dibelanjakan" body="Belum ada order lunas di grup ini. Verifikasi pembayaran dulu di menu Orders." />
        ) : (
          <>
            <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4 no-print">
              {[
                ["Toko", String(groups.length)],
                ["Total item", String(totalQty)],
                ["Order paid", String(listOrders.length)],
                ["Modal belanja", rupiah(grandTotal)],
              ].map(([l, v]) => (
                <div key={l} className="panel p-4">
                  <p className="text-[11px] font-bold tracking-wider text-ink/60 uppercase">{l}</p>
                  <p className="mt-1 font-display text-xl font-bold tabular-nums">{v}</p>
                </div>
              ))}
            </div>

            <div className="mb-6 no-print">
              <div className="flex justify-between text-sm font-semibold">
                <span>Progress ceklis</span>
                <span>{doneCount}/{allKeys.length}</span>
              </div>
              <div className="mt-1.5 h-3 overflow-hidden rounded-full border-2 border-ink bg-paper">
                <div className="h-full bg-pink-deep transition-all" style={{ width: `${allKeys.length ? (doneCount / allKeys.length) * 100 : 0}%` }} />
              </div>
            </div>

            <div className="grid gap-5 lg:grid-cols-2">
              {groups.map((g) => {
                const storeDone = g.rows.every((r) => checked.includes(`${g.store}::${r.productId}`));
                return (
                  <section key={g.store} className={cn("panel print-plain break-inside-avoid overflow-hidden", storeDone && "opacity-70")}>
                    <header className={cn("flex items-center justify-between gap-3 border-b-2 border-ink px-4 py-3", storeDone ? "bg-green/25" : "bg-yellow")}>
                      <p className="flex min-w-0 flex-wrap items-center gap-2 font-display text-lg font-bold">
                        <MapPin className="size-4 shrink-0" /> <span className="min-w-0 break-words">{g.store}</span>
                        {g.boxOrders ? <span className="rounded-full border-2 border-ink bg-paper px-2 text-[11px]">{g.boxOrders} order pakai box</span> : null}
                      </p>
                      <p className="shrink-0 font-display font-bold tabular-nums">{rupiah(g.total)}</p>
                    </header>
                    <RestaurantNotesBox notes={g.notes} className="m-3" />
                    <ul className="divide-y divide-ink/15">
                      {g.rows.map((r) => {
                        const key = `${g.store}::${r.productId}`;
                        const done = checked.includes(key);
                        return (
                          <li key={key}>
                            <label className="flex min-h-14 cursor-pointer items-center gap-3 px-4 py-2.5 hover:bg-cream">
                              <input type="checkbox" className="peer sr-only" checked={done} onChange={() => toggleChecklist(scope, key)} />
                              <span className={cn("grid size-7 shrink-0 place-items-center rounded-md border-2 border-ink peer-focus-visible:ring-4 peer-focus-visible:ring-pink-deep/30", done ? "bg-pink text-ink" : "bg-paper")}>
                                {done && <Check className="size-4" strokeWidth={3} />}
                              </span>
                              <span className={cn("min-w-0 flex-1", done && "text-ink/50 line-through")}>
                                <span className="block font-semibold break-words">{r.name}</span>
                                <span className="text-xs text-ink/60">{rupiah(r.price)} / pcs · dari {r.orders} order</span>
                                {r.types.length > 1 || !picked ? (
                                  <span className="mt-0.5 flex flex-wrap gap-1">
                                    {r.types.map((t) => <span key={t} className="rounded-full border border-ink px-1.5 text-[10px] font-bold">{ORDER_TYPE_LABEL[t]}</span>)}
                                  </span>
                                ) : null}
                              </span>
                              <span className="shrink-0 text-right">
                                <span className="block font-display text-xl font-bold">×{r.qty}</span>
                                <span className="text-xs tabular-nums text-ink/60">{rupiah(r.price * r.qty)}</span>
                              </span>
                            </label>
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
            <div className="mt-6 flex items-center justify-between gap-3 rounded-xl border-2 border-ink bg-ink p-5 text-cream print-plain">
              <p className="font-display font-bold uppercase">Total modal belanja</p>
              <p className="font-display text-2xl font-bold tabular-nums">{rupiah(grandTotal)}</p>
            </div>
          </>
        )}
      </div>
    </>
  );
}
