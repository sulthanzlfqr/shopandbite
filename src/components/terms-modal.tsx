"use client";

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { Modal } from "@/components/modal";
import { TermsList } from "@/components/terms-list";
import { TERMS_AGREE_LABEL, TERMS_TITLE } from "@/lib/terms";

export function TermsModal({ open, onClose, onAccept }: { open: boolean; onClose: () => void; onAccept: () => void }) {
  const [agreed, setAgreed] = useState(false);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={TERMS_TITLE}
      footer={
        <div className="space-y-3">
          <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm font-semibold">
            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-[#F28AB8]" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
            {TERMS_AGREE_LABEL}
          </label>
          <button type="button" disabled={!agreed} onClick={onAccept} className="btn-primary min-h-12 w-full disabled:cursor-not-allowed disabled:opacity-40">
            Lanjut checkout <ArrowRight className="size-4" />
          </button>
        </div>
      }
    >
      <TermsList />
    </Modal>
  );
}
