"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertTriangle, Check, Copy, ImagePlus, Info, Loader2, MessageCircle, PackageSearch, PartyPopper, Upload } from "lucide-react";
import { FoodImage } from "@/components/food-image";
import { QrPlaceholder } from "@/components/qr-placeholder";
import { PaymentPicker, ProviderTile } from "@/components/payment-picker";
import { EmptyState, OrderStatusBadge, PaymentStatusBadge, SummaryRow } from "@/components/ui";
import { batchLabel } from "@/lib/availability";
import { BANKS, CONTACT, EWALLETS } from "@/lib/config";
import { cn, formatDateTime, paymentMethodLabel, rupiah, waLink } from "@/lib/format";
import { errorMessage } from "@/lib/api";
import { useStore } from "@/lib/store";
import { AWAITING_VERIFICATION, canUploadProof, MAX_PROOF_SIZE, MAX_PROOF_UPLOADS, PROOF_TYPES, proofNeedsReupload, proofStageOpen, uploadLimitReached, uploadsUsed } from "@/lib/proof/rules";
import type { Order, PaymentMethod } from "@/lib/types";

function ProofUpload({ order }: { order: Order }) {
  const { uploadProof, notify } = useStore();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const editable = canUploadProof(order);
  const limitReached = proofStageOpen(order) && uploadLimitReached(order);
  const unclear = proofNeedsReupload(order);
  const checking = !!order.proof && AWAITING_VERIFICATION.includes(order.paymentStatus) && !unclear;
  const rejected = order.paymentStatus === "rejected";

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  if (!editable && !order.proof && !limitReached) return null;

  const choose = (f: File) => {
    setError(null);
    if (!PROOF_TYPES.includes(f.type)) return setError("Format file harus JPG, PNG, atau WEBP.");
    if (f.size > MAX_PROOF_SIZE) return setError("Ukuran file maksimal 5 MB.");
    setFile(f);
    setPreview(URL.createObjectURL(f));
  };

  const submit = async () => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      await uploadProof(order.id, file);
      setFile(null);
      setPreview(null);
      notify("Bukti bayar terupload");
    } catch (err) {
      setError(errorMessage(err, "Upload gagal. Coba lagi ya."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6 rounded-xl border-2 border-dashed border-ink p-4">
      <p className="flex items-center gap-2 font-display font-bold"><ImagePlus className="size-4 text-pink-deep" /> Upload bukti bayar (opsional)</p>
      <p className="mt-1 text-xs text-ink/60">
        Selain lewat WhatsApp, kamu bisa upload screenshot bukti bayar di sini. Admin tetap ngecek manual, jadi status baru jadi Lunas setelah diverifikasi.
      </p>
      <p className="mt-1 text-xs text-ink/60">Bukti pembayaran akan dicek otomatis dengan bantuan AI (Google Gemini) sebelum diverifikasi admin.</p>
      {order.proof && (
        <p className="mt-3 flex items-center gap-2 text-sm font-semibold">
          <Check className="size-4 text-green-deep" /> Bukti terupload {formatDateTime(order.proof.uploadedAt)}
        </p>
      )}
      {checking && <p className="mt-2 rounded-md bg-yellow/50 px-3 py-2 text-sm font-semibold">Bukti lagi dicek admin, biasanya gak lama kok.</p>}
      {unclear && (
        <p className="mt-2 flex items-start gap-2 rounded-md bg-yellow px-3 py-2 text-sm font-semibold">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Buktinya kurang jelas nih, coba upload ulang screenshot yang lebih jelas ya.
        </p>
      )}
      {rejected && order.proofRejection && (
        <p className="mt-2 flex items-start gap-2 rounded-md bg-red-100 px-3 py-2 text-sm font-semibold">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Bukti ditolak admin: {order.proofRejection.reason}
        </p>
      )}
      {limitReached && (
        <p className="mt-3 text-sm font-semibold">
          Kamu udah upload bukti {MAX_PROOF_UPLOADS} kali.{" "}
          <a href={waLink(`Halo admin, aku mau konfirmasi bukti bayar pesanan ${order.id}.`)} target="_blank" rel="noreferrer" className="underline underline-offset-4">Hubungi admin via WhatsApp</a>
        </p>
      )}
      {editable && (
        <div className="mt-3 space-y-3">
          {preview && <FoodImage key={preview} src={preview} alt="Preview bukti bayar" label="" className="aspect-[4/3] w-full max-w-xs rounded-lg border-2 border-ink" />}
          <div className="flex flex-wrap gap-2">
            <label className={cn("btn-ghost btn-sm min-h-11 cursor-pointer", busy && "pointer-events-none opacity-60")}>
              <ImagePlus className="size-4" /> {file ? "Ganti file" : order.proof ? "Upload ulang" : "Pilih file"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) choose(f);
                }}
              />
            </label>
            {file && (
              <button type="button" onClick={submit} disabled={busy} className="btn-dark btn-sm min-h-11">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} {busy ? "Mengupload..." : "Upload bukti"}
              </button>
            )}
          </div>
          <p className="text-xs text-ink/50">JPG, PNG, atau WEBP · maks 5 MB · sisa {MAX_PROOF_UPLOADS - uploadsUsed(order)} kali upload</p>
          {error && <p className="text-sm font-medium text-red-700">{error}</p>}
        </div>
      )}
    </div>
  );
}

function steps(m: PaymentMethod, provider?: string) {
  if (m.type === "qris") {
    return [
      "Buka aplikasi e-wallet atau m-banking yang bisa scan QRIS.",
      "Scan kode QRIS di halaman ini, terus masukin nominal sesuai total bayar.",
      "Selesaikan pembayaran dan screenshot bukti bayarnya.",
    ];
  }
  if (m.type === "ewallet") {
    return [
      `Buka aplikasi ${provider} kamu.`,
      "Pilih menu kirim/transfer, masukin nomor tujuan di bawah.",
      "Pastikan nama penerima sesuai, kirim nominal pas sesuai total bayar.",
      "Screenshot bukti transfernya.",
    ];
  }
  return [
    `Transfer lewat ATM, m-banking, atau internet banking ke rekening ${provider} di bawah.`,
    "Transfer nominal pas sesuai total bayar biar gampang dicek.",
    "Simpan atau screenshot bukti transfernya.",
  ];
}

export function PaymentPage() {
  const params = useSearchParams();
  const { orders, batches, setOrderPayment, markProofSent, hydrated, ordersReady, customer, notify } = useStore();
  const [copied, setCopied] = useState<string | null>(null);
  const [marking, setMarking] = useState(false);
  const id = params.get("order");
  const isNew = params.get("new") === "1";
  const order = orders.find((o) => o.id === id);

  if (!hydrated || !ordersReady) return <div className="h-[70vh]" />;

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

  const batch = batches.find((b) => b.id === order.batchId);
  const m = order.paymentMethod;
  const ew = m.type === "ewallet" ? EWALLETS.find((e) => e.code === m.provider) : undefined;
  const bank = m.type === "bank" ? BANKS.find((b) => b.code === m.provider) : undefined;
  const editable = order.paymentStatus === "unpaid" || order.paymentStatus === "rejected";
  const paid = order.paymentStatus === "paid";

  const message = [
    "Halo admin Shop and Bite! Aku mau konfirmasi pembayaran.",
    "",
    `Order ID: ${order.id}`,
    `Nama: ${order.customerName}`,
    `Metode pembayaran: ${paymentMethodLabel(m)}`,
    `Jumlah bayar: ${rupiah(order.total)}`,
    batch ? `Batch: ${batchLabel(batch)}` : "",
    "",
    "Bukti pembayaran aku lampirin di chat ini ya.",
  ]
    .filter((l, i, arr) => l !== "" || arr[i - 1] !== "")
    .join("\n");

  const copy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setTimeout(() => setCopied(null), 1500);
    } catch {
      notify("Gagal nyalin, salin manual ya");
    }
  };

  const copyBtn = (text: string, k: string) => (
    <button type="button" onClick={() => copy(text, k)} className="btn-ghost btn-sm min-h-10 shrink-0">
      {copied === k ? <Check className="size-4" /> : <Copy className="size-4" />} Salin
    </button>
  );

  return (
    <div className="mx-auto max-w-6xl px-4 pt-8 pb-28 sm:px-6 md:pb-20 lg:px-8">
      {isNew ? (
        <div className="grid-pink flex items-start gap-4 rounded-2xl border-2 border-ink p-5 shadow-hard sm:p-7">
          <span className="grid size-12 shrink-0 place-items-center rounded-full border-2 border-ink bg-yellow">
            <PartyPopper className="size-6" />
          </span>
          <div>
            <h1 className="display text-4xl sm:text-5xl">Yeay! Pesanan kamu berhasil dibuat.</h1>
            <p className="mt-2 text-ink/80">Tinggal bayar, terus kirim buktinya ke admin lewat WhatsApp ya.</p>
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
                <PaymentPicker value={m} onChange={(next) => setOrderPayment(order.id, next)} />
              ) : (
                <p className="font-display text-lg font-bold">{paymentMethodLabel(m)}</p>
              )}
            </div>

            <div className="mt-6 rounded-xl border-2 border-ink bg-yellow-soft p-5 text-ink">
              {m.type === "qris" && (
                <div className="text-center">
                  <p className="kicker text-pink-deep">Scan QRIS · Shop and Bite</p>
                  <div className="mx-auto mt-4 w-full max-w-[240px] rounded-lg border-4 border-cream bg-white p-2">
                    <QrPlaceholder seed={order.id} className="w-full" />
                  </div>
                  <p className="mt-3 text-[11px] text-ink/60">Placeholder prototype. Bukan kode pembayaran asli.</p>
                </div>
              )}
              {ew && (
                <div>
                  <div className="flex items-center gap-3">
                    <ProviderTile name={ew.name} color={ew.color} textColor={ew.textColor} className="h-10 min-w-20" />
                    <p className="kicker text-pink-deep">Kirim ke {ew.name}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-paper p-3">
                    <div>
                      <p className="text-[11px] text-ink/60 uppercase">Nomor tujuan</p>
                      <p className="font-display text-xl font-bold tracking-wide">{ew.account}</p>
                      <p className="text-xs text-ink/70">a.n. {ew.accountName}</p>
                    </div>
                    {copyBtn(ew.account, "acc")}
                  </div>
                  <p className="mt-2 text-[11px] text-ink/55">Nomor e-wallet masih placeholder, diatur di config.</p>
                </div>
              )}
              {bank && (
                <div>
                  <div className="flex items-center gap-3">
                    <ProviderTile name={bank.name} color={bank.color} textColor={bank.textColor} className="h-10 min-w-20" />
                    <p className="kicker text-pink-deep">Transfer {bank.name}</p>
                  </div>
                  <div className="mt-4 flex items-center justify-between gap-3 rounded-lg bg-paper p-3">
                    <div className="min-w-0">
                      <p className="text-[11px] text-ink/60 uppercase">Nomor rekening</p>
                      <p className="font-display text-xl font-bold tracking-wide break-all">{bank.accountNumber}</p>
                      <p className="text-xs text-ink/70">a.n. {bank.accountName}</p>
                    </div>
                    {copyBtn(bank.accountNumber.replace(/\D/g, ""), "acc")}
                  </div>
                  <p className="mt-2 text-[11px] text-ink/55">Nomor rekening masih placeholder, diatur di config.</p>
                </div>
              )}
            </div>

            <div className="mt-6 flex items-end justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold tracking-wider text-ink/60 uppercase">Total bayar</p>
                <p className="font-display text-4xl font-bold text-pink-deep tabular-nums">{rupiah(order.total)}</p>
              </div>
              {copyBtn(String(order.total), "total")}
            </div>

            <a href={waLink(message)} target="_blank" rel="noreferrer" className="btn-primary mt-6 min-h-14 w-full !bg-green text-base hover:!bg-[#a6dcb8]">
              <MessageCircle className="size-5" /> Konfirmasi via WhatsApp
            </a>
            <p className="mt-2 text-center text-xs text-ink/60">
              WhatsApp kebuka ke admin ({CONTACT.whatsappDisplay}) dengan pesan yang udah diisi. Kamu tetap perlu tekan kirim dan lampirin bukti bayar sendiri.
            </p>
            {editable && (
              <button
                type="button"
                disabled={marking}
                onClick={async () => {
                  setMarking(true);
                  try {
                    await markProofSent(order.id);
                    notify("Sip! Ditandai udah kirim bukti, tunggu dicek admin ya");
                  } catch (err) {
                    notify(errorMessage(err, "Gagal menandai bukti, coba lagi ya"));
                  } finally {
                    setMarking(false);
                  }
                }}
                className="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md border-2 border-dashed border-ink text-sm font-semibold hover:bg-pink-soft disabled:opacity-60"
              >
                {marking && <Loader2 className="size-4 animate-spin" />} Aku udah kirim bukti bayar via WhatsApp
              </button>
            )}
            <ProofUpload order={order} />
          </div>
        </div>

        <div className="space-y-6">
          <div className={cn("flex gap-3 rounded-xl border-2 border-ink p-4 text-sm", paid ? "bg-green/25" : "bg-yellow")}>
            <Info className="size-5 shrink-0" />
            <p>
              {paid
                ? "Pembayaran udah diverifikasi admin. Pesananmu masuk daftar belanja batch ini."
                : "Pembayaran gak terdeteksi otomatis. Status baru jadi Lunas setelah admin ngecek bukti bayar yang kamu kirim lewat WhatsApp."}
            </p>
          </div>

          <div className="rounded-xl border-2 border-ink bg-paper p-5 sm:p-6">
            <p className="font-display text-xl font-bold">Cara bayar</p>
            <ol className="mt-4 space-y-4">
              {[...steps(m, ew?.name ?? bank?.name), "Tekan tombol WhatsApp, kirim pesannya, terus lampirin bukti bayar.", "Admin cek manual, lalu status pembayaranmu diupdate."].map((t, i) => (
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
              <OrderStatusBadge value={order.status} id />
            </div>
            <p className="mt-1 text-xs text-ink/60">
              {formatDateTime(order.createdAt)} · {batch ? batchLabel(batch) : ""} · {order.delivery === "courier" ? `Dikirim ke ${order.addressLabel ?? order.city ?? "-"}` : "Ambil sendiri di Bandung"}
            </p>
            <ul className="mt-4 space-y-2 text-sm">
              {order.items.map((i) => (
                <li key={i.productId} className="flex justify-between gap-3">
                  <span>{i.name} <span className="text-ink/50">×{i.qty} · {i.restaurantName}</span></span>
                  <span className="shrink-0 tabular-nums">{rupiah(i.price * i.qty)}</span>
                </li>
              ))}
            </ul>
            <div className="my-4 border-t-2 border-dashed border-ink" />
            <div className="space-y-2">
              <SummaryRow label="Subtotal produk" value={rupiah(order.subtotal)} />
              <SummaryRow label="Fee jastip" value={rupiah(order.jastipTotal)} />
              <SummaryRow label="Ongkir" value={rupiah(order.deliveryFee)} />
              <SummaryRow label="Total" value={rupiah(order.total)} strong />
            </div>
          </div>

          <Link href={order.customerId ? `/account/orders/${order.id}` : `/track?order=${order.id}`} className="btn-ghost w-full">
            <PackageSearch className="size-4" /> Cek status pesanan
          </Link>
        </div>
      </div>
    </div>
  );
}
