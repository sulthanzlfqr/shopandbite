"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowLeft, Loader2, MapPin, ReceiptText, ShieldCheck, UserPlus } from "lucide-react";
import { StampBadge, Wordmark } from "@/components/brand";
import { Modal } from "@/components/modal";
import { authProvider, DEMO_GOOGLE_ACCOUNT } from "@/lib/auth";
import { useStore } from "@/lib/store";

function GoogleMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" className={className} aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function LoginPage() {
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") || "/account";
  const { signIn, customer } = useStore();
  const [chooser, setChooser] = useState(false);
  const [other, setOther] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const go = async (account?: { name: string; email: string }) => {
    if (account) {
      if (account.name.trim().length < 2) return setError("Nama minimal 2 karakter");
      if (!/^\S+@\S+\.\S+$/.test(account.email)) return setError("Format email belum bener");
    }
    setError(null);
    setBusy(true);
    const user = await authProvider.signInWithGoogle(account);
    signIn(user);
    setBusy(false);
    setChooser(false);
    router.push(next.startsWith("/") ? next : "/account");
  };

  return (
    <div className="grid-pink min-h-[calc(100dvh-8rem)] px-4 py-10 sm:py-16">
      <div className="mx-auto grid max-w-5xl items-center gap-10 lg:grid-cols-2">
        <div className="relative hidden lg:block">
          <p className="display text-7xl">
            Halo,
            <br />
            <span className="outline-ink text-yellow">pencari</span>
            <br />
            jajan!
          </p>
          <ul className="mt-8 space-y-3">
            {[
              { icon: MapPin, t: "Simpan alamat rumah, kantor, atau kos" },
              { icon: ReceiptText, t: "Pantau semua pesanan dari satu tempat" },
              { icon: ShieldCheck, t: "Gak perlu bikin password baru" },
            ].map((x) => (
              <li key={x.t} className="flex items-center gap-3 rounded-lg border-2 border-ink bg-cream px-4 py-3 font-semibold">
                <x.icon className="size-5 text-pink-deep" /> {x.t}
              </li>
            ))}
          </ul>
          <StampBadge className="absolute -top-6 right-6 size-28" text="YOUR CRAVINGS · OUR MISSION · " />
        </div>

        <div className="mx-auto w-full max-w-md rounded-2xl border-2 border-ink bg-cream p-6 shadow-hard sm:p-8">
          <Link href="/" className="mb-6 inline-flex min-h-10 items-center gap-2 text-sm font-semibold hover:text-pink-deep">
            <ArrowLeft className="size-4" /> Balik ke beranda
          </Link>
          <Wordmark className="text-3xl" />
          <h1 className="display mt-6 text-4xl sm:text-5xl">Masuk atau daftar</h1>
          <p className="mt-2 text-ink/70">Satu akun buat simpan alamat, pantau pesanan, dan checkout lebih cepat.</p>

          {customer ? (
            <div className="mt-8 rounded-lg border-2 border-ink bg-paper p-4 text-sm">
              Kamu udah masuk sebagai <strong>{customer.name}</strong>.
              <Link href="/account" className="btn-primary mt-3 w-full">Ke akun saya</Link>
            </div>
          ) : (
            <button type="button" onClick={() => setChooser(true)} className="btn mt-8 w-full bg-white text-ink shadow-hard normal-case hover:bg-paper">
              <GoogleMark className="size-5" /> <span className="font-sans text-base font-semibold tracking-normal">Lanjut dengan Google</span>
            </button>
          )}
          <p className="mt-4 text-xs text-ink/55">
            Prototype: login Google masih simulasi, belum terhubung ke Google beneran dan gak nyimpen password atau data akun Google kamu.
          </p>
        </div>
      </div>

      <Modal open={chooser} onClose={() => !busy && setChooser(false)} title="Pilih akun">
        <div className="mx-auto max-w-sm">
          <div className="flex items-center gap-2 text-sm text-ink/70">
            <GoogleMark className="size-5" /> Lanjut ke <strong className="text-ink">Shop and Bite</strong>
          </div>
          {!other ? (
            <>
              <button type="button" disabled={busy} onClick={() => go()} className="mt-5 flex w-full items-center gap-3 rounded-lg border-2 border-ink bg-paper p-3 text-left hover:bg-pink-soft disabled:opacity-60">
                <span className="grid size-10 place-items-center rounded-full border-2 border-ink bg-yellow font-display font-bold">NP</span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{DEMO_GOOGLE_ACCOUNT.name}</span>
                  <span className="block truncate text-xs text-ink/60">{DEMO_GOOGLE_ACCOUNT.email} · akun demo</span>
                </span>
                {busy && <Loader2 className="size-5 animate-spin" />}
              </button>
              <button type="button" disabled={busy} onClick={() => setOther(true)} className="mt-2 flex min-h-12 w-full items-center gap-3 rounded-lg border-2 border-dashed border-ink px-3 text-left text-sm font-semibold hover:bg-paper">
                <UserPlus className="size-5" /> Pakai akun lain
              </button>
            </>
          ) : (
            <form
              className="mt-5 space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                go({ name, email });
              }}
            >
              <div>
                <label className="label" htmlFor="g-name">Nama</label>
                <input id="g-name" className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
              </div>
              <div>
                <label className="label" htmlFor="g-email">Email</label>
                <input id="g-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="kamu@gmail.com" />
              </div>
              {error && <p className="text-sm font-medium text-red-700">{error}</p>}
              <div className="flex gap-2">
                <button type="button" className="btn-ghost btn-sm min-h-11" onClick={() => setOther(false)}>Kembali</button>
                <button type="submit" disabled={busy} className="btn-primary btn-sm min-h-11 flex-1">{busy ? <Loader2 className="size-4 animate-spin" /> : "Lanjut"}</button>
              </div>
            </form>
          )}
          <p className="mt-5 text-xs text-ink/55">Simulasi pemilih akun Google. Di versi production, bagian ini diganti popup Google asli lewat Firebase Authentication.</p>
        </div>
      </Modal>
    </div>
  );
}
