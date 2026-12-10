"use client";

import Link from "next/link";
import { ArrowRight, BadgeCheck, ClipboardList, Timer, Wallet } from "lucide-react";
import { ANTRI_MAX_DAYS_AHEAD } from "@/lib/antri";
import { cn, rupiah } from "@/lib/format";
import type { AntriSettings } from "@/lib/types";
import { stagger, useReveal } from "@/lib/motion";
import { QueueTicket } from "@/components/shop/queue-ticket";

const STEPS = [
  { icon: ClipboardList, title: "Isi data", body: "Pilih resto, tanggal, jam datang, dan jumlah orang. Pre-order makanan kalau restonya bisa." },
  { icon: BadgeCheck, title: "Admin konfirmasi", body: "Kami cek dulu slotnya, biasanya dalam beberapa jam." },
  { icon: Wallet, title: "Bayar", body: "Setelah dikonfirmasi, bayar dan upload bukti di website." },
  { icon: Timer, title: "Kami antriin", body: "Di hari H kami yang antri. Kamu dikabarin pas giliran hampir dipanggil." },
];

export function AntriPriceTable({ antri, className }: { antri: AntriSettings; className?: string }) {
  const p = antri.prices;
  const small = `≤ ${antri.largeFrom - 1} orang`;
  const large = `≥ ${antri.largeFrom} orang`;
  return (
    <div className={cn("overflow-hidden rounded-xl border-2 border-ink bg-cream", className)}>
      <table className="w-full text-left text-sm">
        <caption className="sr-only">Harga jasa antri</caption>
        <thead className="bg-yellow">
          <tr>
            <th scope="col" className="px-4 py-3 font-display font-bold uppercase">Hari</th>
            <th scope="col" className="px-4 py-3 text-right font-display font-bold uppercase">{small}</th>
            <th scope="col" className="px-4 py-3 text-right font-display font-bold uppercase">{large}</th>
          </tr>
        </thead>
        <tbody className="divide-y-2 divide-ink/15 tabular-nums">
          <tr>
            <th scope="row" className="px-4 py-3 font-semibold">Weekday</th>
            <td className="px-4 py-3 text-right font-display font-bold">{rupiah(p.weekdaySmall)}</td>
            <td className="px-4 py-3 text-right font-display font-bold">{rupiah(p.weekdayLarge)}</td>
          </tr>
          <tr>
            <th scope="row" className="px-4 py-3 font-semibold">Weekend & tanggal merah</th>
            <td className="px-4 py-3 text-right font-display font-bold">{rupiah(p.weekendSmall)}</td>
            <td className="px-4 py-3 text-right font-display font-bold">{rupiah(p.weekendLarge)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}

export function AntriSteps() {
  return (
    <ol className="grid gap-4 sm:grid-cols-2">
      {STEPS.map((s, i) => (
        <li key={s.title} style={stagger(i)} className="reveal-item flex gap-4 rounded-xl border-2 border-ink bg-cream p-5">
          <span className="display text-5xl text-pink-deep">{i + 1}</span>
          <div>
            <div className="flex items-center gap-2">
              <s.icon className="size-5" />
              <h3 className="font-display text-xl font-bold">{s.title}</h3>
            </div>
            <p className="mt-2 text-sm text-ink/75">{s.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}

export function AntriRules() {
  return (
    <ul className="space-y-2 rounded-xl border-2 border-dashed border-ink/50 p-5 text-sm text-ink/80">
      <li>• Kalau kamu telat atau belum datang pas giliran dipanggil, antrian <strong>hangus</strong>.</li>
      <li>• Antrian hangus dan pesanan yang udah mulai diantriin <strong>gak bisa direfund</strong>.</li>
    </ul>
  );
}

export function HomeJasaAntri({ antri }: { antri: AntriSettings }) {
  const ref = useReveal<HTMLElement>();
  return (
    <section ref={ref} id="jasa-antri" data-testid="home-jasa-antri" className="scroll-mt-24 border-b-2 border-ink bg-paper py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <p className="reveal-item kicker mb-3 text-pink-deep">Jasa antri</p>
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="reveal-item lg:col-span-5">
            <h2 className="display text-5xl sm:text-6xl lg:text-7xl">
              Mau dine in, <span className="text-green-deep">ogah antri?</span>
            </h2>
            <p className="mt-5 max-w-md text-ink/70">
              Kami yang antri di resto incaranmu, kamu tinggal datang pas giliran dipanggil. Harga belum termasuk makanan yang kamu pesan di tempat.
            </p>
            <QueueTicket className="mt-6" />
            <AntriPriceTable antri={antri} className="mt-6" />
          </div>
          <div className="space-y-4 lg:col-span-7">
            <AntriSteps />
            <div className="reveal-item"><AntriRules /></div>
            <div className="reveal-item flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-ink/70">{antri.acceptAntri ? `Bisa pesan sampai ${ANTRI_MAX_DAYS_AHEAD} hari ke depan.` : "Jasa antri lagi tutup sementara."}</p>
              <Link href="/jasa-antri" className="btn-primary">
                Pesan jasa antri <ArrowRight className="size-4" />
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
