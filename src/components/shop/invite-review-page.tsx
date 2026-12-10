"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EmptyState } from "@/components/ui";
import { PageSkeleton } from "@/components/motion";
import { ReviewForm } from "@/components/shop/review-form";
import { apiFetch, errorMessage } from "@/lib/api";
import { inviteTitle, type InviteCheckState } from "@/lib/reviews";
import { loginHref } from "@/lib/login-next";
import { useStore } from "@/lib/store";

type Check = { state: InviteCheckState; error?: string } | { state: "error"; error: string };

function StateCard({ state, title, body, action }: { state: string; title: string; body: string; action: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-3xl px-4 py-20" data-testid="invite-state" data-state={state}>
      <EmptyState title={title} body={body} action={action} />
    </div>
  );
}

export function InviteReviewPage({ token, initial }: { token: string | null; initial: Check }) {
  const { customer, authReady, restaurants } = useStore();
  const uid = customer?.id ?? null;
  const [check, setCheck] = useState<{ key: string; result: Check } | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [done, setDone] = useState(false);
  const signedIn = authReady && !!uid;
  const key = signedIn && token && initial.state === "active" ? `${token}:${uid}:${attempt}` : null;

  useEffect(() => {
    if (!key || !token) return;
    let alive = true;
    apiFetch<Check>("/api/reviews/invite", "POST", { token }, true)
      .then((res) => alive && setCheck({ key, result: res }))
      .catch((err) => alive && setCheck({ key, result: { state: "error", error: errorMessage(err, "Gagal ngecek link. Coba lagi ya.") } }));
    return () => {
      alive = false;
    };
  }, [key, token]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const live = key && check?.key === key ? check.result : null;
  const result: Check = live ?? initial;
  const path = token ? `/u/${token}` : null;

  if (done) {
    return <StateCard state="done" title="Makasih banyak, kak!" body="Ulasanmu udah kami terima dan bakal tampil setelah dicek admin." action={<Link href="/" className="btn-primary mt-2">Balik ke beranda</Link>} />;
  }

  if (result.state === "error") {
    const action = path ? <a href={path} className="btn-primary mt-2" onClick={(e) => { if (live) { e.preventDefault(); retry(); } }}>Coba lagi</a> : null;
    return <StateCard state="error" title="Gagal ngecek link" body={result.error} action={action} />;
  }

  if (result.state !== "active") {
    return <StateCard state={result.state} title={inviteTitle(result.state) ?? "Link gak valid"} body={result.error ?? ""} action={<Link href="/ulasan" className="btn-primary mt-2">Lihat ulasan lain</Link>} />;
  }

  if (!signedIn || !path) {
    return (
      <StateCard
        state="login"
        title="Masuk dulu ya"
        body="Link-nya masih berlaku. Biar ulasannya asli, kirim ulasan perlu masuk pakai akun Google. Satu akun cuma bisa pakai satu link undangan."
        action={<a href={loginHref(path ?? "/ulasan")} className="btn-primary mt-2">Masuk dengan Google</a>}
      />
    );
  }

  if (!live) return <PageSkeleton testId="invite-loading" />;

  return (
    <div className="mx-auto max-w-2xl px-4 pt-8 pb-28 sm:px-6 md:pb-20" data-testid="invite-state" data-state="active">
      <p className="kicker text-pink-deep">Undangan ulasan</p>
      <h1 className="display mt-1 text-5xl">Gimana jastipnya, kak?</h1>
      <p className="mt-2 text-ink/70">Makasih udah langganan di Shop and Bite. Ceritain pengalamanmu dengan jujur ya.</p>
      <div className="mt-6 rounded-xl border-2 border-ink bg-paper p-5 shadow-hard">
        <ReviewForm target={{ source: "invite", token: token! }} fullName={customer!.name} restaurants={restaurants} onDone={() => setDone(true)} />
      </div>
    </div>
  );
}
