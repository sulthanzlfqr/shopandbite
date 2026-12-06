import type { PaymentStatus, ProofCheck, ProofCheckStatus } from "../types";

export type ProofState = "submitted" | "needs_reupload" | "verified" | "rejected";

export const PROOF_STATES: ProofState[] = ["submitted", "needs_reupload", "verified", "rejected"];
export const INTERNAL_COLLECTION = "internal";
export const PROOF_CHECK_DOC = "proofCheck";

export function proofCheckPath(orderId: string) {
  return `orders/${orderId}/${INTERNAL_COLLECTION}/${PROOF_CHECK_DOC}`;
}

export function isProofState(value: unknown): value is ProofState {
  return typeof value === "string" && (PROOF_STATES as string[]).includes(value);
}

export function stateAfterCheck(check: { status: ProofCheckStatus; unclear: boolean }): ProofState {
  return check.status === "unreadable" && check.unclear ? "needs_reupload" : "submitted";
}

export function stateForPayment(paymentStatus: PaymentStatus | undefined, current: ProofState | null | undefined): ProofState | null {
  if (paymentStatus === "paid" || paymentStatus === "refunded") return "verified";
  if (paymentStatus === "rejected") return "rejected";
  return current ?? null;
}

type LegacyOrder = {
  paymentStatus?: PaymentStatus;
  proof?: unknown;
  proofCheck?: (Pick<ProofCheck, "status" | "unclear"> & Record<string, unknown>) | null;
  proofState?: unknown;
};

export function legacyProofState(order: LegacyOrder): ProofState | null {
  if (isProofState(order.proofState)) return order.proofState;
  if (!order.proof) return null;
  const byPayment = stateForPayment(order.paymentStatus, null);
  if (byPayment) return byPayment;
  if (order.paymentStatus === "proof-submitted" || order.paymentStatus === "verification") {
    return order.proofCheck ? stateAfterCheck(order.proofCheck) : "submitted";
  }
  return null;
}

export type ProofCheckMigration = {
  internal: Record<string, unknown> | null;
  proofState: ProofState | null;
  deleteLegacy: boolean;
};

export function planProofCheckMigration(order: LegacyOrder & { proof?: { key?: string } | null }): ProofCheckMigration | null {
  const hasLegacy = order.proofCheck !== undefined;
  const state = legacyProofState(order);
  const needsState = state !== null && order.proofState !== state;
  if (!hasLegacy && !needsState) return null;
  const internal = order.proofCheck ? { ...order.proofCheck, proofKey: order.proof?.key ?? null } : null;
  return { internal, proofState: needsState ? state : null, deleteLegacy: hasLegacy };
}
