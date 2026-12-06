import "server-only";

import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { adminDb } from "@/lib/firebase/admin";
import { alreadyNotified, notifyTarget, parseNotifySettings, type NotifyEvent, type NotifyEventType } from "@/lib/notify/messages";
import { createNotifier } from "@/lib/notify/telegram";

function env() {
  return {
    token: process.env.TELEGRAM_BOT_TOKEN,
    chatIds: process.env.TELEGRAM_CHAT_IDS,
    siteUrl: process.env.NEXT_PUBLIC_SITE_URL,
  };
}

async function isEnabled(db: Firestore, type: NotifyEventType) {
  const snap = await db.collection("settings").doc("notifications").get();
  return parseNotifySettings(snap.data()).events[type];
}

async function claim(db: Firestore, event: NotifyEvent) {
  const target = notifyTarget(event);
  const ref = db.collection(target.collection).doc(target.id);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists) return false;
    if (alreadyNotified(snap.data()?.notifiedAt, target)) return false;
    tx.update(ref, { [`notifiedAt.${target.key}`]: { ref: target.ref, at: FieldValue.serverTimestamp() } });
    return true;
  });
}

function notifier(db: Firestore) {
  return createNotifier({
    env: env(),
    fetch: (input, init) => fetch(input, init),
    isEnabled: (type) => isEnabled(db, type),
    claim: (event) => claim(db, event),
    log: (entry) => console.error(JSON.stringify(entry)),
  });
}

export async function notifyAdmin(event: NotifyEvent) {
  try {
    return await notifier(adminDb()).notify(event);
  } catch {
    console.error(JSON.stringify({ event: "notify-failed", type: event.type, reasons: ["setup"] }));
    return "failed" as const;
  }
}

export async function sendTestNotification() {
  return notifier(adminDb()).sendTest();
}
