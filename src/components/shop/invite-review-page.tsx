"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "@/components/ui";
import { ReviewForm } from "@/components/shop/review-form";
import { apiFetch, errorMessage } from "@/lib/api";
import { inviteTitle, type InviteCheckState } from "@/lib/reviews";
import { loginHref } from "@/lib/login-next";
import { useStore } from "@/lib/store";

type Check = { state: InviteCheckState; error?: string } | { state: "error"; error: string };

export function InviteReviewPage({ token }: { token: string }) {
  const { customer, authReady, hydrated, restaurants } = useStore();
  const uid = customer?.id ?? null;
  const [check, setCheck] = useState<{ key: string; result: Check } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState(false);
  const key = authReady ? `${token}:${uid ?? "guest"}:${attempt}` : null;

  useEffect(() => {
    if (!key) return;
    let alive = true;
    apiFetch<Check>("/api/reviews/invite", "POST", { token }, !!uid)
      .then((res) => alive && setCheck({ key, result: res }))
      .catch((err) => alive && setCheck({ key, result: { state: "error", error: errorMessage(err, "Gagal ngecek link. Coba lagi ya.") } }));
    return () => {
      alive = false;
    };
  }, [key, token, uid]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const result = check && check.key === key ? check.result : null;

  if (!hydrated || !result) return <div className="h-[70vh]" data-testid="invite-loading" />;

  if (done) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState title="Makasih banyak, kak!" body="Ulasanmu udah kami terima dan bakal tampil setelah dicek admin." action={<Link href="/" className="btn-primary mt-2">Balik ke beranda</Link>} />
      </div>
    );
  }

  if (result.state === "error") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20" data-testid="invite-state" data-state="error">
        <EmptyState title="Gagal ngecek link" body={result.error} action={<button type="button" className="btn-primary mt-2" onClick={retry}>Coba lagi</button>} />
      </div>
    );
  }

  if (result.state !== "active") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20" data-testid="invite-state" data-state={result.state}>
        <EmptyState title={inviteTitle(result.state) ?? "Link gak valid"} body={result.error ?? ""} action={<Link href="/ulasan" className="btn-primary mt-2">Lihat ulasan lain</Link>} />
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20" data-testid="invite-state" data-state="login">
        <EmptyState
          title="Masuk dulu ya"
          body="Biar ulasannya asli, kirim ulasan perlu masuk pakai akun Google. Satu akun cuma bisa pakai satu link undangan."
          action={<Link href={loginHref(`/ulasan/${token}`)} className="btn-primary mt-2">Masuk dengan Google</Link>}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pt-8 pb-28 sm:px-6 md:pb-20" data-testid="invite-state" data-state="active">
      <p className="kicker text-pink-deep">Undangan ulasan</p>
      <h1 className="display mt-1 text-5xl">Gimana jastipnya, kak?</h1>
      <p className="mt-2 text-ink/70">Makasih udah langganan di Shop and Bite. Ceritain pengalamanmu dengan jujur ya.</p>
      <div className="mt-6 rounded-xl border-2 border-ink bg-paper p-5 shadow-hard">
        <ReviewForm target={{ source: "invite", token }} fullName={customer.name} restaurants={restaurants} onDone={() => setDone(true)} />
      </div>
    </div>
  );
}
