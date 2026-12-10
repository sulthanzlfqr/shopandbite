"use client";

import { TaxRows } from "@/components/tax-rows";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Check, Copy, Download, Info, MessageCircle, PackageSearch, PartyPopper, Truck } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { BankTile, PaymentPicker } from "@/components/payment-picker";
import { ProofUpload } from "@/components/shop/proof-upload";
import { EmptyState, OrderStatusBadge, PaymentStatusBadge, SummaryRow } from "@/components/ui";
import { batchLabel } from "@/lib/availability";
import { CONTACT, SHIPPING_NOTE } from "@/lib/config";
import { bankOwner, cn, formatDateTime, paymentMethodLabel, rupiah } from "@/lib/format";
import { dadakanPaymentOpen, ORDER_TYPE_LABEL, orderTypeOf } from "@/lib/dadakan";
import { modifierLabel } from "@/lib/modifiers";
import { useStore } from "@/lib/store";
import type { PaymentMethod } from "@/lib/types";
import { useWaLink } from "@/lib/use-wa";
import { Celebrate, PageSkeleton } from "@/components/motion";

function steps(m: PaymentMethod, provider?: string) {
  if (m.type === "qris") {
    return [
      "Buka aplikasi e-wallet atau m-banking yang bisa scan QRIS.",
      "Scan atau download gambar QRIS di halaman ini, terus masukin nominal sesuai total bayar.",
      "Selesaikan pembayaran dan screenshot bukti bayarnya.",
    ];
  }
  return [
    `Transfer lewat ATM, m-banking, atau internet banking ke rekening ${provider ?? "bank"} di bawah.`,
    "Transfer nominal pas sesuai total bayar biar gampang dicek.",
    "Screenshot bukti transfernya.",
  ];
}

export function PaymentPage() {
  const waHref = useWaLink();
  const params = useSearchParams();
  const { orders, batches, setOrderPayment, hydrated, ordersReady, customer, notify, paymentSettings } = useStore();
  const [copied, setCopied] = useState<string | null>(null);
  const id = params.get("order");
  const isNew = params.get("new") === "1";
  const order = orders.find((o) => o.id === id);

  if (!hydrated || !ordersReady) return <PageSkeleton />;

  if (!customer) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState
          title="Masuk dulu yuk"
          body="Halaman pembayaran butuh akun yang dipakai waktu pesan. Masuk pakai Google cuma sekali klik."
          action={<Link href={`/login?next=${encodeURIComponent(id ? `/payment?order=${id}` : "/account/orders")}`} className="btn-primary mt-2">Masuk dengan Google</Link>}
        />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState title="Pesanan gak ketemu" body="Cek lagi link pembayaranmu, atau buka daftar pesanan di akunmu." action={<Link href="/account/orders" className="btn-primary mt-2">Lihat pesananku</Link>} />
      </div>
    );
  }

  if (!dadakanPaymentOpen(order)) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState
          title="Belum bisa bayar"
          body={order.status === "cancelled" ? `${ORDER_TYPE_LABEL[orderTypeOf(order)]} ini udah dibatalkan.` : `${ORDER_TYPE_LABEL[orderTypeOf(order)]} ini lagi dicek admin. Kamu baru bayar setelah dikonfirmasi ya.`}
          action={<Link href={`/account/orders/${order.id}`} className="btn-primary mt-2">Lihat status pesanan</Link>}
        />
      </div>
    );
  }

  const banks = paymentSettings.bankAccounts;
  const batch = batches.find((b) => b.id === order.batchId);
  const m = order.paymentMethod;
  const bank = m.type === "bank" ? banks.find((b) => b.code === m.provider) : undefined;
  const qris = m.type === "qris" ? paymentSettings.qrisImageUrl : null;
  const editable = (order.paymentStatus === "unpaid" || order.paymentStatus === "rejected") && order.status !== "cancelled";
  const paid = order.paymentStatus === "paid";
  const methodLabel = paymentMethodLabel(m, banks);

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      notify("Gagal nyalin, salin manual ya");
    }
  };

  const copyBtn = (text: string, k: string, label = "Salin") => (
    <button type="button" onClick={() => copy(text, k)} className="btn-ghost btn-sm min-h-11 shrink-0">
      {copied === k ? <Check className="size-4" /> : <Copy className="size-4" />} {label}
    </button>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <Celebrate orderId={order.id} />
      {isNew ? (
        <div className="grid-pink flex items-start gap-4 rounded-2xl border-2 border-ink p-5 shadow-hard sm:p-7">
          <span className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-ink bg-yellow">
            <PartyPopper className="size-6" />
          </span>
          <div>
            <h1 className="display text-4xl sm:text-5xl">Yeay! Pesanan kamu berhasil dibuat.</h1>
            <p className="mt-2 text-ink/80">Tinggal bayar, terus upload bukti bayarnya di halaman ini ya.</p>
          </div>
        </div>
      ) : (
        <>
          <p className="kicker text-pink-deep">Pembayaran</p>
          <h1 className="display mt-3 text-5xl sm:text-7xl">Tinggal <span className="text-pink-deep">bayar</span></h1>
        </>
      )}

      <div className="mt-8 grid gap-8 lg:grid-cols-[1.1fr_1fr]">
        <div className="space-y-6">
          <div className="rounded-2xl border-2 border-ink bg-paper p-5 shadow-hard sm:p-7">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold tracking-wider text-ink/60 uppercase">Order ID</p>
                <button type="button" onClick={() => copy(order.id, "id")} className="group flex min-h-11 items-center gap-2 font-display text-2xl font-bold">
                  {order.id}
                  {copied === "id" ? <Check className="size-5 text-green-deep" /> : <Copy className="size-4 text-ink/40 group-hover:text-ink" />}
                </button>
              </div>
              <PaymentStatusBadge value={order.paymentStatus} id />
            </div>

            <div className="mt-5">
              <p className="label">Metode pembayaran</p>
              {editable ? (
                <PaymentPicker value={m} settings={paymentSettings} onChange={(next) => setOrderPayment(order.id, next)} />
              ) : (
                <p className="font-display text-lg font-bold">{methodLabel}</p>
              )}
            </div>

            <div className="mt-6 flex flex-wrap items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[11px] font-bold tracking-wider text-ink/60 uppercase">Total bayar</p>
                <p className="font-display text-4xl font-bold text-pink-deep tabular-nums">{rupiah(order.total)}</p>
              </div>
              {copyBtn(String(order.total), "total", "Salin nominal")}
            </div>
            {order.delivery === "courier" && (
              <p className="mt-3 flex items-start gap-2 rounded-lg border-2 border-dashed border-ink px-3 py-2 text-xs">
                <Truck className="mt-0.5 size-4 shrink-0 text-pink-deep" /> {SHIPPING_NOTE}
              </p>
            )}

            <div className="mt-6 rounded-xl border-2 border-ink bg-yellow-soft p-5 text-ink">
              {m.type === "qris" &&
                (qris ? (
                  <div className="text-center">
                    <p className="kicker text-pink-deep">Scan QRIS · Shop and Bite</p>
                    <div className="mx-auto mt-4 w-full max-w-[260px] rounded-lg border-4 border-cream bg-white p-2">
                      <FoodImage src={qris} alt="QRIS Shop and Bite" label="" className="aspect-square w-full" />
                    </div>
                    <a href={qris} download target="_blank" rel="noreferrer" className="btn-ghost btn-sm mt-4 min-h-11">
                      <Download className="size-4" /> Download QRIS
                    </a>
                  </div>
                ) : (
                  <p className="text-sm font-semibold">QRIS lagi gak tersedia. Pilih transfer bank ya.</p>
                ))}
              {m.type === "bank" &&
                (bank ? (
                  <div>
                    <div className="flex items-center gap-3">
                      <BankTile code={bank.code} name={bank.name} className="h-10 min-w-20" />
                      <p className="kicker text-pink-deep">Transfer {bank.name}</p>
                    </div>
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-paper p-3">
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="text-[11px] text-ink/60 uppercase">Nomor rekening</p>
                        <p className="font-display text-xl font-bold tracking-wide break-all">{bank.accountNumber}</p>
                        <p className="text-xs text-ink/70">{bankOwner(bank)}</p>
                      </div>
                      {copyBtn(bank.accountNumber, "acc", "Salin nomor")}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm font-semibold">Rekening ini udah gak aktif. Pilih rekening lain ya.</p>
                ))}
              {m.type === "ewallet" && <p className="text-sm font-semibold">E-wallet udah gak dipakai. Chat admin buat info pembayaran pesanan ini ya.</p>}
            </div>

            <div id="kirim-bukti" className="scroll-mt-24">
              <ProofUpload order={order} className="mt-6" />
            </div>

            {order.proof || order.proofUploaded ? (
            <a href={waHref("c-confirm-payment", order)} target="_blank" rel="noreferrer" className="btn-primary mt-6 min-h-14 w-full !bg-green text-base hover:!bg-[#a6dcb8]">
              <MessageCircle className="size-5" /> Konfirmasi pesanan via WhatsApp
            </a>
            ) : null}
            <p className="mt-2 text-center text-xs text-ink/60">WhatsApp ke admin ({CONTACT.whatsappDisplay}) cuma buat konfirmasi pesanan. Bukti bayar tetap di-upload di website ya.</p>
          </div>
        </div>

        <div className="space-y-6">
          <div className={cn("flex gap-3 rounded-xl border-2 border-ink p-4 text-sm", paid ? "bg-green/25" : "bg-yellow")}>
            <Info className="size-5 shrink-0" />
            <p>
              {paid
                ? "Pembayaran udah diverifikasi admin. Pesananmu masuk daftar belanja batch ini."
                : "Kirim bukti bayar di website ya. Status baru jadi Lunas setelah admin verifikasi."}
            </p>
          </div>

          <div className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
            <p className="font-display text-xl font-bold">Cara bayar</p>
            <ol className="mt-4 space-y-4">
              {[...steps(m, bank?.name), "Kirim foto bukti bayar lewat kartu Langkah terakhir di halaman ini.", "Konfirmasi pesanan ke admin lewat WhatsApp, terus tunggu admin verifikasi."].map((t, i) => (
                <li key={t} className="flex gap-3 text-sm">
                  <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-pink font-display text-xs font-bold">{i + 1}</span>
                  <span className="pt-0.5">{t}</span>
                </li>
              ))}
            </ol>
          </div>

          <div className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-xl font-bold">Detail pesanan</p>
              <OrderStatusBadge order={order} id />
            </div>
            <p className="mt-1 text-xs text-ink/60">
              {order.queue
                ? `${formatDateTime(order.createdAt)} · ${order.queue.placeName} · ${order.queue.date} datang ${order.queue.arrivalTime} · ${order.queue.people} orang`
                : `${formatDateTime(order.createdAt)} · ${batch ? batchLabel(batch) : ""} · ${order.delivery === "courier" ? `Dikirim ke ${order.addressLabel ?? order.city ?? "-"}` : "Ambil sendiri di Bandung"}`}
            </p>
            <ul className="mt-4 space-y-2 text-sm">
              {order.queue?.preOrder.map((l, idx) => (
                <li key={`${l.itemId}-${idx}`} className="flex justify-between gap-3">
                  <span>{l.name}{l.modifiers.length > 0 && <span className="text-ink/50"> ({modifierLabel(l.modifiers)})</span>} <span className="text-ink/50">×{l.qty}</span></span>
                  <span className="shrink-0 tabular-nums">{rupiah(l.lineTotal)}</span>
                </li>
              ))}
              {order.items.map((i) => (
                <li key={i.productId} className="flex justify-between gap-3">
                  <span>{i.name} <span className="text-ink/50">×{i.qty} · {i.restaurantName}</span></span>
                  <span className="shrink-0 tabular-nums">{rupiah(i.price * i.qty)}</span>
                </li>
              ))}
            </ul>
            <div className="my-4 border-t-2 border-dashed border-ink" />
            <div className="space-y-2">
              {order.queue ? (
                <>
                  <SummaryRow label={`Jasa antri (${order.queue.people} orang)`} value={rupiah(order.queueFee ?? 0)} />
                  {order.queue.preOrderTotal > 0 && <SummaryRow label="Pre-order makanan" value={rupiah(order.queue.preOrderTotal)} />}
                  <TaxRows order={order} fallbackName={order.queue.placeName} />
                </>
              ) : (
                <>
                  <SummaryRow label="Subtotal produk" value={rupiah(order.subtotal)} />
                  <TaxRows order={order} />
                  <SummaryRow label="Biaya jasa" value={rupiah(order.jastipTotal)} />
                </>
              )}

              {(order.priorityFee ?? 0) > 0 && <SummaryRow label="Biaya prioritas" value={rupiah(order.priorityFee ?? 0)} />}
              {order.deliveryFee > 0 && <SummaryRow label="Ongkir (pesanan lama)" value={rupiah(order.deliveryFee)} />}
              <SummaryRow label="Total" value={rupiah(order.total)} strong />
            </div>
          </div>

          <Link href={`/account/orders/${order.id}`} className="btn-ghost w-full">
            <PackageSearch className="size-4" /> Cek status pesanan
          </Link>
        </div>
      </div>
    </div>
  );
}
