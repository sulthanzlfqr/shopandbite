"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, ClipboardCopy, FileUp, RotateCcw, Upload } from "lucide-react";
import { Modal, PageHeader } from "@/components/admin/admin-shell";
import { NumberInput } from "@/components/number-input";
import { apiFetch, errorMessage } from "@/lib/api";
import { formatFee, groupTierText } from "@/lib/fees";
import { ratePercent } from "@/lib/tax";
import { cn, rupiah } from "@/lib/format";
import type { LastImport } from "@/lib/menu-import/apply";
import { MENU_IMPORT_EXAMPLE_TEXT, MENU_IMPORT_PROMPT } from "@/lib/menu-import/docs";
import { previewImport, summaryText, type FieldChange, type ImportSummary, type ProductRow, type ProductStatus } from "@/lib/menu-import/plan";
import { IMPORT_CATEGORIES, issueText, parseMenuImport, type ImportIssue, type MenuImport } from "@/lib/menu-import/schema";
import { summarizeHours, type OpeningHours } from "@/lib/opening-hours";
import { useStore } from "@/lib/store";
import type { FeeGroup, FeeRule, FoodCategory, ModifierGroup, RestaurantTax } from "@/lib/types";


const STATUS_LABEL: Record<ProductStatus, string> = { new: "Baru", price: "Harga berubah", other: "Berubah lainnya", same: "Sama" };
const STATUS_TONE: Record<ProductStatus, string> = { new: "bg-green", price: "bg-pink", other: "bg-pink-soft", same: "bg-paper" };
const STATUS_ORDER: Record<ProductStatus, number> = { new: 0, price: 1, other: 2, same: 3 };
const MATCH_LABEL = { target: "dipilih manual", slug: "cocok lewat slug", name: "cocok lewat nama" } as const;

type ApplyResult = { restaurantId: string; restaurantName: string; summary: ImportSummary; message: string; last: LastImport };

function newImportId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function show(field: string, value: unknown): string {
  if (value === null || value === undefined || value === "") return "kosong";
  if (field === "price" || field === "bundleFee") return typeof value === "number" ? rupiah(value) : String(value);
  if (field === "feeRule" || field === "feeOverride") {
    const f = value as FeeRule;
    const extra = [f.minQty ? `min ${f.minQty}` : "", f.boxMultiple ? `box kelipatan ${f.boxMultiple}` : ""].filter(Boolean).join(", ");
    return `${formatFee(f.amount, f.unit)}${extra ? ` (${extra})` : ""}`;
  }
  if (field === "openingHours") return summarizeHours(value as OpeningHours);
  if (field === "tax") {
    const t = value as RestaurantTax;
    return t.pricesIncludeTax ? "harga sudah termasuk PPN" : `belum termasuk PPN ${ratePercent(t.rate)}`;
  }
  if (field === "feeGroups") return (value as FeeGroup[]).map((g) => `${g.name}: ${groupTierText(g)}`).join("; ") || "kosong";
  if (field === "modifiers") return (value as ModifierGroup[]).map((g) => `${g.name}: ${g.options.map((o) => o.name).join("/")}`).join("; ") || "kosong";
  if (typeof value === "boolean") return value ? "ya" : "tidak";
  if (Array.isArray(value)) return value.join(", ") || "kosong";
  return String(value);
}

function copyText(text: string, notify: (m: string) => void, label: string) {
  navigator.clipboard.writeText(text).then(
    () => notify(`${label} disalin`),
    () => notify("Gagal menyalin. Salin manual dari kotak di bawah ya."),
  );
}

function IssueList({ title, items, tone }: { title: string; items: ImportIssue[]; tone: "error" | "warn" }) {
  if (!items.length) return null;
  return (
    <div role={tone === "error" ? "alert" : undefined} className={cn("rounded-lg border-2 border-ink p-4", tone === "error" ? "bg-red-100" : "bg-yellow/40")}>
      <p className="mb-2 flex items-center gap-2 text-sm font-bold"><AlertTriangle className="size-4" /> {title} ({items.length})</p>
      <ul className="max-h-60 space-y-1 overflow-y-auto font-mono text-xs">
        {items.map((it, i) => <li key={i} className="break-words">{issueText(it)}</li>)}
      </ul>
    </div>
  );
}

function Changes({ changes }: { changes: FieldChange[] }) {
  if (!changes.length) return null;
  return (
    <ul className="space-y-1 text-xs">
      {changes.map((c) => (
        <li key={c.field} className="break-words">
          <span className="font-semibold">{c.label}:</span> <span className="text-ink/55 line-through">{show(c.field, c.before)}</span> → <span>{show(c.field, c.after)}</span>
        </li>
      ))}
    </ul>
  );
}

export function MenuImportPage() {
  const { restaurants, rawProducts, batches, notify } = useStore();
  const [text, setText] = useState("");
  const [target, setTarget] = useState("");
  const [data, setData] = useState<MenuImport | null>(null);
  const [errors, setErrors] = useState<ImportIssue[]>([]);
  const [warnings, setWarnings] = useState<ImportIssue[]>([]);
  const [deactivate, setDeactivate] = useState<Record<string, boolean>>({});
  const [addToBatches, setAddToBatches] = useState(true);
  const [applying, setApplying] = useState(false);
  const applyLock = useRef(false);
  const [importId, setImportId] = useState("");
  const [applyError, setApplyError] = useState<string | null>(null);
  const [result, setResult] = useState<ApplyResult | null>(null);
  const [last, setLast] = useState<LastImport | null>(null);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [undoing, setUndoing] = useState(false);

  const plan = useMemo(() => (data ? previewImport(data, { restaurants, products: rawProducts, batches, targetRestaurantId: target || null }) : null), [data, restaurants, rawProducts, batches, target]);
  const [focusId, setFocusId] = useState<string | null>(null);
  const restaurantId = result?.restaurantId ?? plan?.restaurant.id ?? (target || focusId);
  const openBatches = batches.filter((b) => b.status === "open" && Array.isArray(b.restaurantIds));

  const loadLast = useCallback(async (id: string | null) => {
    if (!id) return setLast(null);
    try {
      const res = await apiFetch<{ last: LastImport | null }>(`/api/admin/menu-import?restaurantId=${encodeURIComponent(id)}`, "GET");
      setLast(res.last);
    } catch {
      setLast(null);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    const id = restaurantId;
    if (!id) return;
    apiFetch<{ last: LastImport | null }>(`/api/admin/menu-import?restaurantId=${encodeURIComponent(id)}`, "GET")
      .then((res) => alive && setLast(res.last))
      .catch(() => alive && setLast(null));
    return () => {
      alive = false;
    };
  }, [restaurantId]);

  const check = () => {
    setResult(null);
    const res = parseMenuImport(text);
    setWarnings(res.warnings);
    if (!res.ok) {
      setErrors(res.errors);
      setData(null);
      return;
    }
    setErrors([]);
    setApplyError(null);
    setImportId(newImportId());
    setData(res.data);
    setDeactivate({});
    setAddToBatches(true);
  };

  const onFile = (file: File | undefined) => {
    if (!file) return;
    if (file.size > 1_000_000) return notify("File terlalu besar (maks 1 MB).");
    file.text().then((t) => setText(t), () => notify("Gagal membaca file."));
  };

  const editProduct = (index: number, patch: Partial<MenuImport["products"][number]>) => {
    setData((d) => (d ? { ...d, products: d.products.map((p, i) => (i === index ? { ...p, ...patch } : p)) } : d));
  };

  const isDeactivated = (id: string) => deactivate[id] ?? plan?.mode === "replace";

  const apply = async () => {
    if (!data || !plan || applyLock.current) return;
    const recheck = parseMenuImport(data);
    if (!recheck.ok) {
      setErrors(recheck.errors);
      return;
    }
    applyLock.current = true;
    setApplying(true);
    setApplyError(null);
    try {
      const deactivateIds = plan.missing.filter((m) => isDeactivated(m.id)).map((m) => m.id);
      const res = await apiFetch<ApplyResult>("/api/admin/menu-import", "POST", { data: recheck.data, targetRestaurantId: target || null, deactivateIds, addToBatches, importId: importId || newImportId() });
      setResult(res);
      setFocusId(res.restaurantId);
      setLast(res.last);
      setData(null);
      setText("");
      setWarnings([]);
      notify(`Import selesai: ${res.message}`);
    } catch (err) {
      const message = errorMessage(err, "Gagal menerapkan import.");
      setApplyError(message);
      notify(message);
      void loadLast(plan.restaurant.id ?? (target || null));
    } finally {
      applyLock.current = false;
      setApplying(false);
    }
  };

  const undo = async () => {
    if (!restaurantId) return;
    setUndoing(true);
    try {
      const res = await apiFetch<{ restored: number }>("/api/admin/menu-import/undo", "POST", { restaurantId });
      notify(`Import terakhir dibatalkan (${res.restored} menu dikembalikan).`);
      setConfirmUndo(false);
      setFocusId(restaurantId);
      setResult(null);
      await loadLast(restaurantId);
    } catch (err) {
      notify(errorMessage(err, "Gagal membatalkan import."));
    } finally {
      setUndoing(false);
    }
  };

  const rows = useMemo(() => {
    if (!plan) return [];
    return [...plan.rows].sort((a, b) => Number(b.needsReview) - Number(a.needsReview) || STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.index - b.index);
  }, [plan]);

  const deactivateCount = plan ? plan.missing.filter((m) => isDeactivated(m.id)).length : 0;
  const writeCount = plan ? plan.counts.new + plan.counts.price + plan.counts.other + deactivateCount : 0;

  return (
    <>
      <PageHeader
        kicker="Menu management"
        title="Import menu (JSON)"
        subtitle="Tambah atau perbarui resto dan menu dari JSON hasil AI. Semua perubahan dicek dulu di preview sebelum diterapkan."
        actions={<Link href="/admin/menu" className="btn-ghost btn-sm min-h-11"><ArrowLeft className="size-4" /> Kembali ke Menu</Link>}
      />

      <section className="panel mb-5 p-4">
        <h2 className="mb-1 font-bold">1. Format & prompt AI</h2>
        <p className="mb-3 text-sm text-ink/65">Kirim foto menu ke AI bareng prompt ini, lalu tempel balasan JSON-nya di bawah.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary btn-sm min-h-11" onClick={() => copyText(MENU_IMPORT_PROMPT, notify, "Prompt AI")}><ClipboardCopy className="size-4" /> Salin prompt AI</button>
          <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => copyText(MENU_IMPORT_EXAMPLE_TEXT, notify, "Format")}><ClipboardCopy className="size-4" /> Salin format</button>
        </div>
        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <details className="rounded-lg border-2 border-ink bg-paper p-3">
            <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">Lihat prompt AI</summary>
            <pre className="mt-2 max-h-80 overflow-auto text-xs whitespace-pre-wrap">{MENU_IMPORT_PROMPT}</pre>
          </details>
          <details className="rounded-lg border-2 border-ink bg-paper p-3">
            <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">Lihat contoh format</summary>
            <pre className="mt-2 max-h-80 overflow-auto text-xs">{MENU_IMPORT_EXAMPLE_TEXT}</pre>
          </details>
        </div>
      </section>

      <section className="panel mb-5 space-y-4 p-4">
        <h2 className="font-bold">2. Tempel JSON</h2>
        <div>
          <label className="label" htmlFor="mi-text">JSON dari AI</label>
          <textarea id="mi-text" rows={10} className="input py-3 font-mono text-xs" value={text} onChange={(e) => setText(e.target.value)} placeholder='{ "schemaVersion": 1, "mode": "merge", ... }' spellCheck={false} />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex min-h-12 cursor-pointer items-center gap-2 rounded-md border-2 border-dashed border-ink bg-paper px-4 text-sm font-semibold">
            <FileUp className="size-4" /> Upload file .json
            <input type="file" accept=".json,application/json" className="sr-only" onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <div>
            <label className="label" htmlFor="mi-target">Resto tujuan (opsional)</label>
            <select id="mi-target" className="input" value={target} onChange={(e) => { setTarget(e.target.value); setResult(null); }}>
              <option value="">Otomatis (cocokkan slug / nama)</option>
              {restaurants.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <p className="mt-1 text-xs text-ink/55">Pilih kalau JSON-nya untuk resto yang sudah ada tapi namanya beda.</p>
          </div>
        </div>
        <button type="button" className="btn-primary btn-sm min-h-11" disabled={!text.trim()} onClick={check}><Check className="size-4" /> Cek & preview</button>
        <IssueList title="JSON belum bisa dipakai" items={errors} tone="error" />
        <IssueList title="Peringatan saat membaca JSON" items={warnings} tone="warn" />
      </section>

      {result && (
        <section role="status" data-testid="import-result" className="mb-5 rounded-xl border-2 border-ink bg-green p-4">
          <p className="font-bold">Import {result.restaurantName} selesai</p>
          <p className="text-sm">{summaryText(result.summary)}{result.summary.feeUpdated ? `, biaya jasa ${result.summary.feeUpdated} menu lain ikut disesuaikan` : ""}.</p>
          <Link href={`/admin/menu?restaurant=${result.restaurantId}`} className="mt-2 inline-flex min-h-11 items-center text-sm font-semibold underline">Lihat menu resto</Link>
        </section>
      )}

      {plan?.error && <div role="alert" className="mb-5 rounded-lg border-2 border-ink bg-red-100 p-4 text-sm font-semibold">{plan.error}</div>}

      {plan && !plan.error && data && (
        <section className="mb-5 space-y-4">
          <div className="panel p-4">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-bold">3. Preview</h2>
              <span className="rounded-full border-2 border-ink bg-yellow px-2.5 py-0.5 text-xs font-bold">Mode {plan.mode}</span>
              <span className="text-xs text-ink/60">Belum ada yang disimpan sampai kamu klik Terapkan.</span>
            </div>
            <div className="mt-3 rounded-lg border-2 border-ink bg-paper p-3">
              <p className="text-sm">
                <span className={cn("mr-2 rounded-full border-2 border-ink px-2 py-0.5 text-xs font-bold", plan.restaurant.status === "new" ? "bg-green" : plan.restaurant.status === "update" ? "bg-pink" : "bg-paper")}>
                  {plan.restaurant.status === "new" ? "Resto baru" : plan.restaurant.status === "update" ? "Resto diperbarui" : "Resto sama"}
                </span>
                <strong>{plan.restaurant.name}</strong>
                {plan.restaurant.matchedBy && <span className="ml-2 text-xs text-ink/60">({MATCH_LABEL[plan.restaurant.matchedBy]})</span>}
              </p>
              <div className="mt-2"><Changes changes={plan.restaurant.changes} /></div>
              {plan.restaurant.warnings.map((w) => <p key={w} className="mt-1 text-xs font-medium text-pink-deep">{w}</p>)}
              {plan.restaurant.status === "new" && (
                <label className="mt-3 flex min-h-11 items-center gap-2 text-sm font-semibold">
                  <input type="checkbox" className="size-5 accent-[#F28AB8]" checked={addToBatches} onChange={(e) => setAddToBatches(e.target.checked)} />
                  Masukkan ke batch aktif? {openBatches.length ? `(${openBatches.map((b) => `#${b.number} ${b.name}`).join(", ")})` : "(gak ada batch open yang perlu ditambah)"}
                </label>
              )}
            </div>
            <ul className="mt-3 flex flex-wrap gap-2 text-xs font-bold">
              <li className="rounded-full border-2 border-ink bg-green px-2.5 py-1">{plan.counts.new} baru</li>
              <li className="rounded-full border-2 border-ink bg-pink px-2.5 py-1">{plan.counts.price} harga berubah</li>
              <li className="rounded-full border-2 border-ink bg-pink-soft px-2.5 py-1">{plan.counts.other} berubah lainnya</li>
              <li className="rounded-full border-2 border-ink bg-paper px-2.5 py-1">{plan.counts.same} sama</li>
              {plan.counts.review > 0 && <li className="rounded-full border-2 border-ink bg-yellow px-2.5 py-1">{plan.counts.review} perlu dicek</li>}
              {plan.missing.length > 0 && <li className="rounded-full border-2 border-ink bg-paper px-2.5 py-1">{plan.missing.length} gak ada di JSON</li>}
            </ul>
          </div>

          <ul className="space-y-2">
            {rows.map((row) => <ProductCard key={row.index} row={row} product={data.products[row.index]} onEdit={(patch) => editProduct(row.index, patch)} />)}
          </ul>

          {plan.missing.length > 0 && (
            <div className="panel p-4">
              <h3 className="font-bold">Gak ada di JSON → akan dinonaktifkan</h3>
              <p className="mb-3 text-xs text-ink/60">{plan.mode === "replace" ? "Mode replace: menu yang dicentang dinonaktifkan (gak dihapus). Hapus centang kalau mau tetap aktif." : "Mode merge: menu ini dibiarkan, kecuali kamu centang buat dinonaktifkan."}</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {plan.missing.map((m) => (
                  <li key={m.id} data-testid="import-missing">
                    <label className="flex min-h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-3 text-sm">
                      <input type="checkbox" className="size-4 accent-ink" checked={isDeactivated(m.id)} onChange={(e) => setDeactivate((s) => ({ ...s, [m.id]: e.target.checked }))} />
                      <span className="min-w-0 flex-1 truncate">{m.name}</span>
                      <span className="tabular-nums text-ink/60">{rupiah(m.price)}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-xl border-2 border-ink bg-cream p-3 lg:bottom-4">
            <p className="text-sm">Akan diterapkan: <strong>{plan.counts.new} baru, {plan.counts.price + plan.counts.other} diperbarui, {deactivateCount} dinonaktifkan</strong></p>
            <button type="button" className="btn-primary btn-sm min-h-11" disabled={applying} aria-busy={applying} data-testid="import-apply" onClick={apply}><Upload className="size-4" /> {applying ? (writeCount ? `Menyimpan ${writeCount} menu…` : "Menyimpan…") : "Terapkan"}</button>
            {applyError && <p role="alert" data-testid="import-apply-error" className="w-full text-sm font-semibold text-red-700">{applyError}</p>}
          </div>
        </section>
      )}

      {last && last.restaurantId === restaurantId && (
        <section data-testid="import-last" className="panel mb-5 p-4">
          <h2 className="font-bold">Import terakhir {last.restaurantName}</h2>
          <p className="text-sm text-ink/70">{last.at} · {last.by} · mode {last.mode} · {summaryText(last.summary)}</p>
          {last.partial && !last.undone && <p className="mt-2 text-sm font-semibold text-red-700">Import ini berhenti di tengah, sebagian menu sudah tersimpan. Batalkan dulu, lalu terapkan ulang.</p>}
          {last.undone ? (
            <p className="mt-2 text-sm font-semibold">Sudah dibatalkan.</p>
          ) : (
            <button type="button" className="btn-ghost btn-sm mt-3 min-h-11" onClick={() => setConfirmUndo(true)}><RotateCcw className="size-4" /> Batalkan import terakhir</button>
          )}
        </section>
      )}

      <Modal
        open={confirmUndo}
        onClose={() => setConfirmUndo(false)}
        title="Batalkan import terakhir?"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setConfirmUndo(false)}>Batal</button>
            <button type="button" className="btn-primary btn-sm min-h-11" disabled={undoing} onClick={undo}>{undoing ? "Membatalkan…" : "Ya, batalkan"}</button>
          </div>
        }
      >
        <p className="text-sm">Field yang diubah import dan status aktif menu dikembalikan seperti sebelum import. Menu baru dari import ini dinonaktifkan (gak dihapus){last?.summary && last.summary.created ? `, ${last.summary.created} menu` : ""}. Perubahan manual setelah import pada field yang sama ikut tertimpa.</p>
      </Modal>
    </>
  );
}

function ProductCard({ row, product, onEdit }: { row: ProductRow; product: MenuImport["products"][number]; onEdit: (patch: Partial<MenuImport["products"][number]>) => void }) {
  const id = `mi-${row.index}`;
  return (
    <li data-testid="import-row" data-name={product.name} data-status={row.status} data-review={row.needsReview ? "1" : "0"} className={cn("rounded-xl border-2 border-ink p-3", row.needsReview ? "bg-yellow/60" : "bg-paper")}>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
        <span className={cn("rounded-full border-2 border-ink px-2 py-0.5 font-bold", STATUS_TONE[row.status])}>{STATUS_LABEL[row.status]}</span>
        {row.needsReview && <span className="rounded-full border-2 border-ink bg-yellow px-2 py-0.5 font-bold">Perlu dicek</span>}
        {row.existingName && row.existingName !== row.name && <span className="text-ink/60">cocok dengan “{row.existingName}”</span>}
        {row.status === "price" && row.priceBefore !== null && <span className="font-semibold tabular-nums">{rupiah(row.priceBefore)} → {rupiah(row.price)}</span>}
      </div>
      <div className="grid gap-2 sm:grid-cols-[1fr_160px_180px]">
        <div>
          <label className="sr-only" htmlFor={`${id}-name`}>Nama menu</label>
          <input id={`${id}-name`} className="input" value={product.name} onChange={(e) => onEdit({ name: e.target.value })} />
        </div>
        <div>
          <label className="sr-only" htmlFor={`${id}-price`}>Harga</label>
          <NumberInput id={`${id}-price`} currency min={1} value={product.price} onValueChange={(v) => v && v > 0 && onEdit({ price: v })} />
        </div>
        <div>
          <label className="sr-only" htmlFor={`${id}-cat`}>Kategori</label>
          <select id={`${id}-cat`} className="input" value={product.category ?? ""} onChange={(e) => onEdit({ category: (e.target.value || null) as FoodCategory | null })}>
            <option value="">Kosong (otomatis)</option>
            {IMPORT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>
      </div>
      {row.changes.length > 0 && <div className="mt-2"><Changes changes={row.changes} /></div>}
      {row.warnings.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-xs font-medium text-pink-deep">
          {row.warnings.map((w) => <li key={w} className="flex gap-1"><AlertTriangle className="mt-0.5 size-3 shrink-0" /> {w}</li>)}
        </ul>
      )}
    </li>
  );
}
