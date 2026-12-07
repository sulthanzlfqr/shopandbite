"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { EmptyState } from "@/components/ui";
import { ReviewForm } from "@/components/shop/review-form";
import { apiFetch } from "@/lib/api";
import { inviteTitle } from "@/lib/reviews";
import { loginHref } from "@/lib/login-next";
import { useStore } from "@/lib/store";

type State = { state: "active" | "used" | "expired" | "revoked" | "invalid"; error?: string };

export function InviteReviewPage({ token }: { token: string }) {
  const { customer, hydrated, restaurants } = useStore();
  const [check, setCheck] = useState<State | null>(null);
  const [done, setDone] = useState(false);

  useEffect(() => {
    let alive = true;
    apiFetch<State>("/api/reviews/invite", "POST", { token }, false)
      .then((res) => alive && setCheck(res))
      .catch(() => alive && setCheck({ state: "invalid", error: "Gagal ngecek link. Coba muat ulang ya." }));
    return () => {
      alive = false;
    };
  }, [token]);

  if (!hydrated || !check) return <div className="h-[70vh]" />;

  if (done) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState title="Makasih banyak, kak!" body="Ulasanmu udah kami terima dan bakal tampil setelah dicek admin." action={<Link href="/" className="btn-primary mt-2">Balik ke beranda</Link>} />
      </div>
    );
  }

  if (check.state !== "active") {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState title={inviteTitle(check.state) ?? "Link gak valid"} body={check.error ?? "Link ulasan ini gak valid."} action={<Link href="/ulasan" className="btn-primary mt-2">Lihat ulasan lain</Link>} />
      </div>
    );
  }

  if (!customer) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-20">
        <EmptyState
          title="Masuk dulu ya"
          body="Biar ulasannya asli, kirim ulasan perlu masuk pakai akun Google. Satu akun cuma bisa pakai satu link undangan."
          action={<Link href={loginHref(`/ulasan/${token}`)} className="btn-primary mt-2">Masuk dengan Google</Link>}
        />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 pt-8 pb-28 sm:px-6 md:pb-20">
      <p className="kicker text-pink-deep">Undangan ulasan</p>
      <h1 className="display mt-1 text-5xl">Gimana jastipnya, kak?</h1>
      <p className="mt-2 text-ink/70">Makasih udah langganan di Shop and Bite. Ceritain pengalamanmu dengan jujur ya.</p>
      <div className="mt-6 rounded-xl border-2 border-ink bg-paper p-5 shadow-hard">
        <ReviewForm target={{ source: "invite", token }} fullName={customer.name} restaurants={restaurants} onDone={() => setDone(true)} />
      </div>
    </div>
  );
}
