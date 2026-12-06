import "server-only";

import { GoogleGenAI } from "@google/genai";
import { FieldValue, type Firestore, type Transaction } from "firebase-admin/firestore";
import type { ClaimStore } from "@/lib/proof/check";
import { createExtractor, DEFAULT_GEMINI_MODEL } from "@/lib/proof/extract";
import { takeSlot } from "@/lib/proof/rate-limit";
import type { FieldOps } from "@/lib/proof/internal";
import { INTERNAL_COLLECTION, PROOF_CHECK_DOC } from "@/lib/proof/state";

export function geminiModel() {
  return process.env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
}

let client: GoogleGenAI | undefined;

export function geminiExtractor() {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  if (!client) client = new GoogleGenAI({ apiKey });
  const ai = client;
  return createExtractor((params) => ai.models.generateContent(params), geminiModel());
}

async function claim(db: Firestore, collection: string, id: string, orderId: string) {
  const ref = db.collection(collection).doc(id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const owner = snap.exists ? (snap.data()?.orderId as string | undefined) : undefined;
    if (owner && owner !== orderId) return false;
    if (!owner) tx.set(ref, { orderId, createdAt: FieldValue.serverTimestamp() });
    return true;
  });
}

export async function releaseReferenceTx(db: Firestore, tx: Transaction, reference: string, orderId: string) {
  const ref = db.collection("paymentRefs").doc(reference);
  const snap = await tx.get(ref);
  return () => {
    if (snap.exists && snap.data()?.orderId === orderId) tx.delete(ref);
  };
}

export function firestoreClaimStore(db: Firestore): ClaimStore {
  return {
    claimHash: (hash, orderId) => claim(db, "proofHashes", hash, orderId),
    claimReference: (reference, orderId) => claim(db, "paymentRefs", reference, orderId),
    releaseReference: async (reference, orderId) => {
      await db.runTransaction(async (tx) => {
        const apply = await releaseReferenceTx(db, tx, reference, orderId);
        apply();
      });
    },
  };
}

export async function takeCheckSlot(db: Firestore, uid: string, now = Date.now()) {
  const ref = db.collection("rateLimits").doc(`proofCheck_${uid}`);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const slot = takeSlot(snap.data()?.history, now);
    if (slot.allowed) tx.set(ref, { history: slot.history, updatedAt: FieldValue.serverTimestamp() });
    return slot;
  });
}

export async function recipientNames(db: Firestore) {
  const snap = await db.collection("settings").doc("payment").get();
  const names = snap.data()?.paymentRecipientNames;
  return Array.isArray(names) ? names.filter((n): n is string => typeof n === "string" && n.trim().length > 0) : [];
}

export const fieldOps: FieldOps = {
  now: () => FieldValue.serverTimestamp(),
  increment: (n) => FieldValue.increment(n),
  remove: () => FieldValue.delete(),
};

export function proofCheckRef(db: Firestore, orderId: string) {
  return db.collection("orders").doc(orderId).collection(INTERNAL_COLLECTION).doc(PROOF_CHECK_DOC);
}
