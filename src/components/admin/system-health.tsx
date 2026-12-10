"use client";

import { useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/api";

type Health = {
  now: number;
  snapshot: { exists: boolean; version: number | null; builtAt: number | null; fullAt: number | null; rebuildingAt: number | null; parts: number | null };
  instance: {
    startedAt: number;
    fullReads: number;
    byReason: Record<string, number>;
    lastFullRead: { at: number; reason: string; route: string } | null;
    writeFailures: number;
    lastWriteFailure: { at: number; key: string; reason: string; error: string } | null;
    servingFromMemory: string[];
  };
};

const time = (ms: number | null | undefined) => (ms ? new Date(ms).toLocaleString("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium", timeStyle: "short" }) + " WIB" : "-");

function age(ms: number | null, now: number) {
  if (!ms) return "";
  const minutes = Math.max(0, Math.round((now - ms) / 60000));
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  return hours < 48 ? `${hours} jam lalu` : `${Math.floor(hours / 24)} hari lalu`;
}

function Row({ label, value, testId }: { label: string; value: React.ReactNode; testId?: string }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 px-4 py-2 text-sm">
      <dt className="text-ink/65">{label}</dt>
      <dd className="text-right font-medium" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}

const fetchHealth = () => apiFetch<Health>("/api/admin/health", "GET");

export function SystemHealthPanel() {
  const [data, setData] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const settle = (alive: () => boolean) =>
    fetchHealth().then(
      (d) => {
        if (!alive()) return;
        setData(d);
        setError(null);
        setLoading(false);
      },
      (err) => {
        if (!alive()) return;
        setError(errorMessage(err, "Gagal memuat kesehatan sistem."));
        setLoading(false);
      },
    );

  const load = () => {
    setLoading(true);
    void settle(() => true);
  };

  useEffect(() => {
    let alive = true;
    void settle(() => alive);
    return () => {
      alive = false;
    };
  }, []);

  const snap = data?.snapshot;
  const inst = data?.instance;
  const reasons = inst ? Object.entries(inst.byReason).map(([k, v]) => `${k} ${v}`).join(", ") : "";

  return (
    <section className="panel mt-6 max-w-2xl p-5" data-testid="system-health">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-lg font-bold">Kesehatan sistem</p>
          <p className="mt-1 text-sm text-ink/65">Snapshot katalog publik dan jumlah baca penuh koleksi produk/resto. Angka baca penuh dihitung per instance server yang melayani permintaan ini, sejak instance itu mulai.</p>
        </div>
        <button type="button" className="btn-ghost btn-sm min-h-11 shrink-0" onClick={load} disabled={loading} aria-label="Muat ulang kesehatan sistem">
          {loading ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
        </button>
      </div>
      {error && <p className="mt-3 text-sm font-medium text-red-700">{error}</p>}
      {data && snap && inst && (
        <dl className="mt-4 divide-y-2 divide-ink/10 rounded-lg border-2 border-ink bg-paper">
          <Row label="Snapshot katalog" value={snap.exists ? `versi ${snap.version ?? "?"}${snap.parts ? `, ${snap.parts} dokumen` : ""}` : "belum ada"} testId="health-snapshot-version" />
          <Row label="Terakhir ditulis" value={snap.builtAt ? `${time(snap.builtAt)} (${age(snap.builtAt, data.now)})` : "-"} />
          <Row label="Rebuild penuh terakhir" value={snap.fullAt ? `${time(snap.fullAt)} (${age(snap.fullAt, data.now)})` : "-"} />
          {snap.rebuildingAt && <Row label="Sedang dibangun ulang sejak" value={time(snap.rebuildingAt)} />}
          <Row label="Baca penuh sejak instance mulai" value={`${inst.fullReads}${reasons ? ` (${reasons})` : ""}`} testId="health-full-reads" />
          <Row label="Instance mulai" value={time(inst.startedAt)} />
          {inst.lastFullRead && <Row label="Baca penuh terakhir" value={`${time(inst.lastFullRead.at)}, ${inst.lastFullRead.reason} di ${inst.lastFullRead.route}`} />}
          <Row label="Gagal tulis snapshot" value={inst.writeFailures ? `${inst.writeFailures}x, terakhir ${time(inst.lastWriteFailure?.at)}: ${inst.lastWriteFailure?.error ?? ""}` : "0"} testId="health-write-failures" />
          {inst.servingFromMemory.length > 0 && <Row label="Disajikan dari memori" value={inst.servingFromMemory.join(", ")} />}
        </dl>
      )}
    </section>
  );
}
