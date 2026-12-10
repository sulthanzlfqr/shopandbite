"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  CalendarRange,
  ClipboardList,
  ExternalLink,
  LayoutDashboard,
  LogOut,
  Menu,
  MoreHorizontal,
  Package,
  ReceiptText,
  Settings,
  Store,
  Wallet,
  BadgePercent,
  MessageSquareHeart,
  Star,
  Landmark,
  Users,
  MessageCircle,
  X,
} from "lucide-react";
import { SoundToggle, useAdminAlerts } from "@/components/admin/admin-alerts";
import { Wordmark } from "@/components/brand";
import { AdminProvider } from "@/lib/admin-provider";
import { apiFetch, ApiError } from "@/lib/api";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/format";
import { WaQueueResume, WaSheetHost } from "@/components/admin/wa-sheet";
import { BumpOnIncrease } from "@/components/motion";

const nav = [
  { href: "/admin/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/orders", label: "Orders", icon: ReceiptText },
  { href: "/admin/antri", label: "Jasa Antri", icon: Users },
  { href: "/admin/restaurants", label: "Restaurants", icon: Store },
  { href: "/admin/menu", label: "Menu", icon: Package },
  { href: "/admin/batches", label: "Batches", icon: CalendarRange },
  { href: "/admin/shopping-list", label: "Shopping List", icon: ClipboardList },
  { href: "/admin/finance", label: "Finance", icon: Wallet },
  { href: "/admin/payments", label: "Pembayaran", icon: Landmark },
  { href: "/admin/vouchers", label: "Voucher", icon: BadgePercent },
  { href: "/admin/requests", label: "Request Resto", icon: MessageSquareHeart },
  { href: "/admin/reviews", label: "Ulasan", icon: Star },
  { href: "/admin/whatsapp", label: "Template WA", icon: MessageCircle },
  { href: "/admin/settings", label: "Settings", icon: Settings },
];

const bottomNav = [
  { href: "/admin/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/admin/orders", label: "Orders", icon: ReceiptText },
  { href: "/admin/shopping-list", label: "Belanja", icon: ClipboardList },
  { href: "/admin/menu", label: "Menu", icon: Package },
];

function AdminLoading() {
  return <div className="grid min-h-dvh place-items-center bg-cream"><p className="display animate-pulse text-2xl">Loading…</p></div>;
}

type ServerCheck = { uid: string; state: "ok" | "error" };

export function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { admin, hydrated, customer, logout } = useStore();
  const uid = admin ? customer?.id ?? null : null;
  const [check, setCheck] = useState<ServerCheck | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (hydrated && !admin) router.replace("/admin/login");
  }, [hydrated, admin, router]);

  useEffect(() => {
    if (!hydrated || !uid) return;
    let alive = true;
    apiFetch("/api/admin/session", "GET")
      .then(() => {
        if (alive) setCheck({ uid, state: "ok" });
      })
      .catch(async (err) => {
        if (!alive) return;
        if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
          await logout();
          router.replace("/admin/login");
          return;
        }
        setCheck({ uid, state: "error" });
      });
    return () => {
      alive = false;
    };
  }, [hydrated, uid, attempt, logout, router]);

  if (!hydrated || !admin) return <AdminLoading />;
  const current = check?.uid === uid ? check.state : null;
  if (current === "error") {
    return (
      <div className="grid min-h-dvh place-items-center bg-cream p-6 text-center">
        <div>
          <p className="font-display text-xl font-bold">Gagal memeriksa akses owner</p>
          <p className="mt-1 text-sm text-ink/65">Cek koneksi internet, lalu coba lagi.</p>
          <button type="button" className="btn-primary mt-4" onClick={() => { setCheck(null); setAttempt((n) => n + 1); }}>Coba lagi</button>
        </div>
      </div>
    );
  }
  if (current !== "ok") return <AdminLoading />;

  return (
    <AdminProvider>
      <AdminChrome>{children}</AdminChrome>
      <WaSheetHost />
    </AdminProvider>
  );
}

function AdminChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { logout, customer } = useStore();
  const [open, setOpen] = useState(false);
  const { count: pending, soundOn, toggleSound } = useAdminAlerts(pathname);

  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  const links = (
    <ul className="space-y-1">
      {nav.map(({ href, label, icon: Icon }) => {
        const active = pathname.startsWith(href);
        return (
          <li key={href}>
            <Link
              href={href}
              className={cn(
                "flex min-h-11 items-center gap-3 rounded-md px-3 text-sm font-semibold transition",
                active ? "bg-pink-strong text-ink" : "text-cream/75 hover:bg-cream/10 hover:text-cream",
              )}
            >
              <Icon className="size-[18px]" />
              <span className="flex-1">{label}</span>
              {href === "/admin/orders" && pending > 0 && (
                <BumpOnIncrease value={pending} label={`${pending} order perlu tindakan`} className={cn("inline-block rounded-full px-2 text-[11px] font-bold", active ? "bg-pink text-ink" : "bg-yellow text-ink")} />
              )}
            </Link>
          </li>
        );
      })}
    </ul>
  );

  const footer = (
    <div className="space-y-1 border-t border-cream/15 pt-4">
      <Link href="/" target="_blank" className="flex min-h-11 items-center gap-3 rounded-md px-3 text-sm text-cream/60 hover:text-cream">
        <ExternalLink className="size-4" /> Lihat website
      </Link>
      <SoundToggle on={soundOn} onToggle={toggleSound} />
      <button
        type="button"
        onClick={async () => {
          await logout();
          router.replace("/admin/login");
        }}
        className="flex min-h-10 w-full items-center gap-3 rounded-md px-3 text-sm text-cream/60 hover:text-cream"
      >
        <LogOut className="size-4" /> Logout
      </button>
      <div className="mt-3 flex items-center gap-3 rounded-md bg-cream/10 p-3">
        <span className="grid size-9 place-items-center rounded-full bg-yellow font-display font-bold text-ink">SB</span>
        <div className="min-w-0 text-xs">
          <p className="font-semibold text-cream">Owner</p>
          <p className="truncate text-cream/50">{customer?.email ?? ""}</p>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh bg-cream lg:grid lg:grid-cols-[248px_1fr] print:block print:min-h-0 print:bg-white">
      <aside className="sticky top-0 hidden h-dvh flex-col bg-ink p-4 lg:flex no-print">
        <Link href="/admin/dashboard" className="mb-1 block px-3 py-3">
          <Wordmark light className="text-xl" />
        </Link>
        <p className="kicker mb-6 px-3 text-[10px] text-yellow">Owner dashboard</p>
        <nav className="flex-1">{links}</nav>
        {footer}
      </aside>

      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b-2 border-ink bg-ink px-4 text-cream lg:hidden no-print">
        <Wordmark light className="text-lg" />
        <button type="button" onClick={() => setOpen(true)} aria-label="Buka menu admin" className="grid size-11 place-items-center rounded-md bg-cream/10">
          <Menu className="size-5" />
        </button>
      </header>

      <div className={cn("fixed inset-0 z-50 lg:hidden", open ? "visible" : "invisible")}>
        <div className={cn("absolute inset-0 bg-ink/60 transition-opacity", open ? "opacity-100" : "opacity-0")} onClick={() => setOpen(false)} />
        <div className={cn("absolute inset-y-0 right-0 flex w-[82%] max-w-xs flex-col bg-ink p-4 transition-transform", open ? "translate-x-0" : "translate-x-full")}>
          <div className="mb-6 flex items-center justify-between">
            <p className="kicker text-yellow">Menu</p>
            <button type="button" onClick={() => setOpen(false)} aria-label="Tutup" className="grid size-11 place-items-center rounded-md bg-cream/10 text-cream">
              <X className="size-5" />
            </button>
          </div>
          <nav className="min-h-0 flex-1 overflow-y-auto">{links}</nav>
          {footer}
        </div>
      </div>

      <main className="min-w-0 px-4 py-6 pb-24 sm:px-6 lg:px-10 lg:py-10 print:p-0"><WaQueueResume />{children}</main>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-paper pb-[env(safe-area-inset-bottom)] lg:hidden no-print">
        <ul className="grid h-16 grid-cols-5">
          {bottomNav.map(({ href, label, icon: Icon }) => {
            const active = pathname.startsWith(href);
            return (
              <li key={href}>
                <Link href={href} className={cn("relative flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-bold uppercase", active ? "text-pink-deep" : "text-ink/60")}>
                  <Icon className="size-5" strokeWidth={active ? 2.6 : 2} />
                  {href === "/admin/orders" && pending > 0 && (
                    <BumpOnIncrease value={pending} label={`${pending} order perlu tindakan`} className="absolute top-1.5 left-1/2 ml-1.5 min-w-4 rounded-full border border-ink bg-yellow px-1 text-center text-[10px] leading-4 text-ink" />
                  )}
                  {label}
                </Link>
              </li>
            );
          })}
          <li>
            <button type="button" onClick={() => setOpen(true)} aria-label="Menu admin lainnya" aria-expanded={open} className={cn("flex h-full w-full flex-col items-center justify-center gap-0.5 text-[10px] font-bold uppercase", !bottomNav.some((n) => pathname.startsWith(n.href)) ? "text-pink-deep" : "text-ink/60")}>
              <MoreHorizontal className="size-5" />
              Lainnya
            </button>
          </li>
        </ul>
      </nav>
    </div>
  );
}

export function PageHeader({ title, kicker, actions, subtitle }: { title: string; kicker?: string; actions?: React.ReactNode; subtitle?: React.ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {kicker && <p className="kicker mb-2 text-pink-deep">{kicker}</p>}
        <h1 className="display text-4xl break-words sm:text-5xl">{title}</h1>
        {subtitle && <p className="mt-2 text-sm text-ink/65">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2 no-print">{actions}</div>}
    </div>
  );
}

export { Modal } from "@/components/modal";

export function StatCard({
  label,
  value,
  hint,
  tone = "paper",
  icon: Icon,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "paper" | "pink" | "ink" | "yellow";
  icon?: React.ComponentType<{ className?: string }>;
}) {
  const tones = {
    paper: "bg-paper text-ink",
    pink: "bg-pink text-ink",
    ink: "bg-pink text-ink",
    yellow: "bg-yellow text-ink",
  };
  return (
    <div className={cn("rounded-xl border-2 border-ink p-4 sm:p-5", tones[tone])}>
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-bold tracking-wider uppercase opacity-75">{label}</p>
        {Icon && <Icon className="size-4 opacity-70" />}
      </div>
      <p className="mt-2 font-display text-xl font-bold break-words tabular-nums sm:text-2xl 2xl:text-3xl">{value}</p>
      {hint && <p className="mt-1 text-xs opacity-70">{hint}</p>}
    </div>
  );
}
