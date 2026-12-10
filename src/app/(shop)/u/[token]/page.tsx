import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { connection } from "next/server";
import { InviteReviewPage } from "@/components/shop/invite-review-page";
import { loadInviteView } from "@/lib/server/invite-view";

export const metadata: Metadata = { title: "Kasih Ulasan", robots: { index: false, follow: false }, referrer: "no-referrer" };

async function InviteGate({ params }: { params: Promise<{ token: string }> }) {
  await connection();
  const [{ token }, requestHeaders] = await Promise.all([params, headers()]);
  const view = await loadInviteView(token, requestHeaders);
  return <InviteReviewPage token={view.token} initial={view.check} />;
}

const NO_SCRIPT_CSS = '[data-invite-fallback]{display:none}@layer theme{div[hidden][id^="S:"]:has([data-testid="invite-state"]){display:block!important}}';

function Fallback() {
  return (
    <div data-invite-fallback="" className="h-[70vh]">
      <noscript>
        <style>{NO_SCRIPT_CSS}</style>
      </noscript>
    </div>
  );
}

export default function Page({ params }: PageProps<"/u/[token]">) {
  return (
    <Suspense fallback={<Fallback />}>
      <InviteGate params={params} />
    </Suspense>
  );
}
