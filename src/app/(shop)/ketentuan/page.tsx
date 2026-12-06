import type { Metadata } from "next";
import { TermsList } from "@/components/terms-list";
import { TERMS_TITLE, TERMS_VERSION } from "@/lib/terms";

export const metadata: Metadata = { title: "Ketentuan Jastip" };

export default function Page() {
  return (
    <div className="mx-auto max-w-3xl px-4 pt-10 pb-28 sm:px-6 md:pb-20 lg:px-8">
      <p className="kicker text-pink-deep">Ketentuan</p>
      <h1 className="display mt-3 text-5xl sm:text-6xl">{TERMS_TITLE}</h1>
      <div className="mt-8 rounded-2xl border-2 border-ink bg-paper p-5 shadow-hard sm:p-7">
        <TermsList />
      </div>
      <p className="mt-4 text-xs text-ink/55">Versi ketentuan {TERMS_VERSION}</p>
    </div>
  );
}
