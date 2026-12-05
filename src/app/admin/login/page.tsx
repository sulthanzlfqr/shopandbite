"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AlertCircle, ArrowLeft, Loader2 } from "lucide-react";
import { StampBadge, Wordmark } from "@/components/brand";
import { GoogleMark } from "@/components/account/login-page";
import { apiFetch, ApiError, errorMessage } from "@/lib/api";
import { authErrorMessage, authProvider } from "@/lib/auth";
import { useStore } from "@/lib/store";

export default function AdminLoginPage() {
  const router = useRouter();
  const { admin, hydrated, refreshClaims } = useStore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (hydrated && admin && !busy) router.replace("/admin/dashboard");
  }, [hydrated, admin, busy, router]);

  const submit = async () => {
    setError(null);
    setBusy(true);
    let user;
    try {
      user = await authProvider.signInWithGoogle();
    } catch (err) {
      setError(authErrorMessage(err));
      setBusy(false);
      return;
    }
    try {
      await apiFetch("/api/admin/claim", "POST");
      const ok = await refreshClaims();
      if (!ok) throw new ApiError(403, "Akses owner belum aktif. Coba masuk lagi ya.");
      router.replace("/admin/dashboard");
    } catch (err) {
      await authProvider.signOut().catch(() => {});
      setError(
        err instanceof ApiError && err.status === 403
          ? `${user.email} bukan akun owner Shop and Bite. Masuk pakai akun Google owner yang terdaftar.`
          : errorMessage(err, "Gagal memeriksa akses owner. Coba lagi ya."),
      );
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="relative hidden overflow-hidden border-r-2 border-ink bg-pink p-12 text-ink lg:flex lg:flex-col lg:justify-between">
        <Wordmark light className="text-3xl" />
        <div>
          <p className="kicker text-ink">Owner dashboard</p>
          <p className="display mt-4 text-7xl xl:text-8xl">
            Your cravings.
            <br />
            <span className="text-ink">Our mission.</span>
          </p>
        </div>
        <p className="text-sm text-ink/75">Kelola pesanan, batch jastip, daftar belanja, dan keuangan dari satu tempat.</p>
        <StampBadge className="absolute top-10 right-10 size-36" text="OWNER ONLY · SHOP AND BITE · " />
      </div>
      <div className="flex flex-col justify-center bg-cream px-5 py-10 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <Link href="/" className="mb-10 inline-flex min-h-11 items-center gap-2 text-sm font-semibold hover:text-pink-deep">
            <ArrowLeft className="size-4" /> Kembali ke website
          </Link>
          <Wordmark className="text-3xl lg:hidden" />
          <h1 className="display mt-6 text-5xl">Owner login</h1>
          <p className="mt-2 text-sm text-ink/70">Masuk pakai akun Google owner. Hanya email yang terdaftar sebagai owner yang bisa membuka dashboard.</p>
          <div className="mt-8 space-y-5">
            <button type="button" onClick={submit} disabled={busy || !hydrated} className="btn w-full bg-white text-ink shadow-hard normal-case hover:bg-paper disabled:opacity-60">
              {busy || !hydrated ? <Loader2 className="size-5 animate-spin" /> : <GoogleMark className="size-5" />}
              <span className="font-sans text-base font-semibold tracking-normal">Masuk dengan Google</span>
            </button>
            {error && (
              <p className="flex items-start gap-2 text-sm font-medium text-red-700">
                <AlertCircle className="mt-0.5 size-4 shrink-0" /> {error}
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
