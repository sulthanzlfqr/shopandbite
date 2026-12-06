"use client";

import { useEffect, useState } from "react";
import { doc, onSnapshot, serverTimestamp, setDoc } from "firebase/firestore";
import { Loader2, Send } from "lucide-react";
import { apiFetch, errorMessage } from "@/lib/api";
import { firestoreErrorMessage } from "@/lib/data/convert";
import { firestore } from "@/lib/firebase/client";
import { cn } from "@/lib/format";
import { NOTIFY_EVENT_LABEL, NOTIFY_EVENT_TYPES, parseNotifySettings, type NotifyEventType, type NotifySettings } from "@/lib/notify/messages";
import { useStore } from "@/lib/store";

export function NotificationSettings() {
  const { notify } = useStore();
  const [settings, setSettings] = useState<NotifySettings | null>(null);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    return onSnapshot(
      doc(firestore(), "settings", "notifications"),
      (snap) => setSettings(parseNotifySettings(snap.data())),
      (err) => {
        setSettings(parseNotifySettings(null));
        notify(firestoreErrorMessage(err, "Gagal memuat pengaturan notifikasi"));
      },
    );
  }, [notify]);

  const toggle = (type: NotifyEventType, on: boolean) => {
    if (!settings) return;
    const events = { ...settings.events, [type]: on };
    setSettings({ events });
    setDoc(doc(firestore(), "settings", "notifications"), { events, updatedAt: serverTimestamp() }, { merge: true })
      .then(() => notify(`Notif ${NOTIFY_EVENT_LABEL[type].toLowerCase()} ${on ? "dinyalakan" : "dimatikan"}`))
      .catch((err) => notify(firestoreErrorMessage(err, "Gagal menyimpan pengaturan notifikasi")));
  };

  const sendTest = async () => {
    setTesting(true);
    setResult(null);
    try {
      const { sent } = await apiFetch<{ sent: number }>("/api/admin/notifications/test", "POST", {});
      setResult({ ok: true, text: `Notif tes terkirim ke ${sent} chat. Cek Telegram kamu.` });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err, "Gagal kirim notif tes.") });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="panel mt-6 max-w-2xl p-5">
      <p className="font-display text-lg font-bold">Notifikasi Telegram</p>
      <p className="mt-1 text-sm text-ink/65">
        Bot Telegram kirim pesan otomatis ke owner/admin. Token bot dan chat ID diatur lewat env <code className="font-mono text-xs">TELEGRAM_BOT_TOKEN</code> dan <code className="font-mono text-xs">TELEGRAM_CHAT_IDS</code>.
      </p>
      <ul className="mt-4 divide-y-2 divide-ink/10 rounded-lg border-2 border-ink bg-paper">
        {NOTIFY_EVENT_TYPES.map((type) => {
          const on = settings?.events[type] ?? true;
          return (
            <li key={type}>
              <label className={cn("flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 text-sm font-semibold", !settings && "pointer-events-none opacity-60")}>
                {NOTIFY_EVENT_LABEL[type]}
                <input type="checkbox" role="switch" aria-checked={on} className="size-5 accent-[#F28AB8]" checked={on} disabled={!settings} onChange={(e) => toggle(type, e.target.checked)} />
              </label>
            </li>
          );
        })}
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button type="button" className="btn-dark btn-sm min-h-11" onClick={sendTest} disabled={testing}>
          {testing ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} {testing ? "Mengirim..." : "Kirim notif tes"}
        </button>
        {result && <p className={cn("text-sm font-medium", result.ok ? "text-green-deep" : "text-red-700")}>{result.text}</p>}
      </div>
    </section>
  );
}
