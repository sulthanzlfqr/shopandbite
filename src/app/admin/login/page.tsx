"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AlertCircle, ArrowLeft, Eye, EyeOff, LogIn } from "lucide-react";
import { StampBadge, Wordmark } from "@/components/brand";
import { useStore } from "@/lib/store";

export default function AdminLoginPage() {
  const router = useRouter();
  const { login } = useStore();
  const [email, setEmail] = useState("owner@shopandbite.id");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email)) return setError("Format email belum benar.");
    if (password.length < 4) return setError("Password minimal 4 karakter (prototype: isi bebas).");
    setError(null);
    login();
    router.push("/admin/dashboard");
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
          <p className="mt-2 text-sm text-ink/70">Prototype visual, tanpa autentikasi asli. Isi password apa saja (min. 4 karakter).</p>
          <form onSubmit={submit} className="mt-8 space-y-5" noValidate>
            <div>
              <label htmlFor="email" className="label">Email</label>
              <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
            </div>
            <div>
              <label htmlFor="password" className="label">Password</label>
              <div className="relative">
                <input
                  id="password"
                  type={show ? "text" : "password"}
                  className="input pr-12"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  placeholder="••••••••"
                />
                <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Sembunyikan password" : "Tampilkan password"} className="absolute top-1/2 right-1 grid size-10 -translate-y-1/2 place-items-center text-ink/60">
                  {show ? <EyeOff className="size-5" /> : <Eye className="size-5" />}
                </button>
              </div>
            </div>
            {error && (
              <p className="flex items-center gap-2 text-sm font-medium text-red-700">
                <AlertCircle className="size-4" /> {error}
              </p>
            )}
            <button type="submit" className="btn-primary w-full">
              <LogIn className="size-4" /> Masuk dashboard
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
