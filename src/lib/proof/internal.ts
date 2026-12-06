import type { PaymentStatus, ProofCheck } from "../types";
import { stateAfterCheck } from "./state";

export type FieldOps = { now: () => unknown; increment: (n: number) => unknown; remove: () => unknown };

export const CHECKABLE: PaymentStatus[] = ["unpaid", "proof-submitted", "verification"];

type CheckLike = Pick<ProofCheck, "reference"> & Partial<ProofCheck>;
type OrderLike = { proofCheck?: CheckLike | null; paymentStatus?: PaymentStatus; status?: string };

export function previousReference(order: OrderLike | undefined, internal: { reference?: string | null } | undefined) {
  return internal?.reference ?? order?.proofCheck?.reference ?? null;
}

export type UploadInput = { key: string; contentType: string; uploadedBy: "customer" | "admin"; source?: string; adminEmail?: string; countUpload: boolean };

export function uploadPatch(input: UploadInput, fv: FieldOps) {
  const proof: Record<string, unknown> = { key: input.key, uploadedAt: fv.now(), contentType: input.contentType, uploadedBy: input.uploadedBy };
  if (input.source) proof.source = input.source;
  if (input.adminEmail) proof.addedBy = input.adminEmail;
  return {
    proof,
    paymentStatus: "proof-submitted",
    proofUploaded: true,
    ...(input.countUpload ? { proofUploads: fv.increment(1) } : {}),
    proofState: "submitted",
    proofCheck: fv.remove(),
    proofRejection: null,
    updatedAt: fv.now(),
  };
}

export function checkWrites(result: Omit<ProofCheck, "checkedAt">, proofKey: string, paymentStatus: PaymentStatus | undefined, fv: FieldOps) {
  const orderPatch: Record<string, unknown> = { proofState: stateAfterCheck(result), proofCheck: fv.remove(), updatedAt: fv.now() };
  if (paymentStatus && CHECKABLE.includes(paymentStatus)) orderPatch.paymentStatus = "verification";
  return { internal: { ...result, proofKey, checkedAt: fv.now() }, orderPatch };
}

export function reviewWrites(
  action: "approve" | "reject",
  order: OrderLike & { status: string },
  internal: CheckLike | undefined,
  input: { reason: string; verifiedBy: string },
  fv: FieldOps,
): { orderPatch: Record<string, unknown>; releaseReference: string | null; internalWrite: Record<string, unknown> | null } {
  const base = { verifiedBy: input.verifiedBy, verifiedAt: fv.now(), updatedAt: fv.now() };
  if (action === "approve") {
    return {
      orderPatch: {
        ...base,
        paymentStatus: "paid",
        proofState: "verified",
        proofRejection: null,
        status: order.status === "awaiting-payment" || order.status === "pending-confirmation" ? "processing" : order.status,
      },
      releaseReference: null,
      internalWrite: null,
    };
  }
  const legacy = order.proofCheck ?? null;
  const releaseReference = previousReference(order, internal);
  const internalWrite = internal ? { reference: null } : legacy ? { ...legacy, reference: null } : null;
  return {
    orderPatch: {
      ...base,
      paymentStatus: "rejected",
      proofState: "rejected",
      proofRejection: { reason: input.reason, at: fv.now() },
      ...(legacy ? { proofCheck: fv.remove() } : {}),
    },
    releaseReference,
    internalWrite,
  };
}
