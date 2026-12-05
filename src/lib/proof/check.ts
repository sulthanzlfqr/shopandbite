import { createHash } from "node:crypto";
import type { ExtractedProof, ProofCheck } from "../types";
import type { ExtractResult } from "./extract";
import { matchReasons, normalizeReference, readability } from "./match";

export type ClaimStore = {
  claimHash: (hash: string, orderId: string) => Promise<boolean>;
  claimReference: (reference: string, orderId: string) => Promise<boolean>;
  releaseReference: (reference: string, orderId: string) => Promise<void>;
};

export type ProofCheckDeps = ClaimStore & {
  extract: ((jpeg: Buffer) => Promise<ExtractResult>) | null;
  preprocess: (image: Buffer) => Promise<Buffer>;
  model: string | null;
  now: () => number;
};

export type ProofCheckInput = {
  orderId: string;
  total: number;
  createdAtMs: number;
  recipientNames: string[];
  image: Buffer;
  previousReference?: string | null;
};

export type ProofCheckResult = Omit<ProofCheck, "checkedAt">;

export const REASON_DISABLED = "Pra-cek otomatis nonaktif, cek manual";
export const REASON_LIMIT = "Pra-cek lagi penuh, cek manual";
export const REASON_FAILED = "Pra-cek gagal, cek manual";
export const REASON_DUPLICATE_HASH = "Gambar bukti ini udah dipakai di order lain";
export const REASON_DUPLICATE_REF = "Nomor referensi udah dipakai di order lain";

export function sha256(image: Buffer) {
  return createHash("sha256").update(image).digest("hex");
}

export async function runProofCheck(deps: ProofCheckDeps, input: ProofCheckInput): Promise<ProofCheckResult> {
  const imageHash = sha256(input.image);
  let claimed: string | null = null;

  const result = (status: ProofCheck["status"], reasons: string[], extracted: ExtractedProof | null = null, unclear = false): ProofCheckResult => ({
    status,
    extracted,
    reasons,
    model: deps.model,
    imageHash,
    reference: claimed,
    unclear,
  });

  try {
    if (!(await deps.claimHash(imageHash, input.orderId))) return result("duplicate", [REASON_DUPLICATE_HASH]);
    if (!deps.extract) return result("needs_review", [REASON_DISABLED]);

    let res: ExtractResult;
    try {
      res = await deps.extract(await deps.preprocess(input.image));
    } catch {
      res = { ok: false, error: "failed" };
    }
    if (!res.ok) return result("unreadable", [res.error === "limit" ? REASON_LIMIT : REASON_FAILED]);

    const extracted = res.data;
    const unreadable = readability(extracted);
    if (unreadable) return result("unreadable", [unreadable], extracted, true);

    const reasons = matchReasons(extracted, { total: input.total, createdAtMs: input.createdAtMs }, input.recipientNames, deps.now());
    const reference = normalizeReference(extracted.reference);
    if (reference) {
      if (!(await deps.claimReference(reference, input.orderId))) return result("duplicate", [REASON_DUPLICATE_REF, ...reasons], extracted);
      claimed = reference;
    }
    return result(reasons.length ? "mismatch" : "match", reasons, extracted);
  } finally {
    const prev = input.previousReference;
    if (prev && prev !== claimed) await deps.releaseReference(prev, input.orderId).catch(() => {});
  }
}
