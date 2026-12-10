"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowUpRight, Home, Menu, ReceiptText, ShoppingBag, Store, User, X } from "lucide-react";
import { Wordmark, InstagramIcon } from "@/components/brand";
import { loginHref } from "@/lib/login-next";
import { useStore } from "@/lib/store";
import { cn, initials, INSTAGRAM_URL } from "@/lib/format";
import { BatchStateText } from "@/components/shop/batch-deadline";
import { SHIPPING_BADGE } from "@/lib/config";
import { HEADER_NAV, menuNumber, NAV } from "@/lib/navigation";
import { useCartBump, useLoopPause } from "@/lib/motion";

const links = HEADER_NAV;

function isActive(href: string, pathname: string) {
  if (href === "/") return pathname === "/";
  if (href.startsWith("/#")) return false;
  return pathname.startsWith(href);
}

export function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn("grid place-items-center rounded-full border-2 border-ink bg-yellow font-display font-bold text-ink", className)}>
      {initials(name) || <User className="size-4" />}
    </span>
  );
}

export function Navbar() {
  const pathname = usePathname();
  const { cartCount, customer } = useStore();
  const bump = useCartBump();
  const marqueeRef = useLoopPause<HTMLDivElement>();
  const [open, setOpen] = useState(false);
  const [lastPath, setLastPath] = useState(pathname);
  if (lastPath !== pathname) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <>
      <div ref={marqueeRef} className="marquee-wrap overflow-hidden border-b-2 border-ink bg-pink py-2 text-ink">
        <div className="marquee loop flex w-max gap-8 font-display text-xs font-bold tracking-[0.18em] whitespace-nowrap uppercase">
          {Array.from({ length: 2 }).map((_, k) => (
            <div key={k} className="flex gap-8" aria-hidden={k === 1 || undefined}>
              <span className="font-extrabold">● <BatchStateText /></span>
              <span>{SHIPPING_BADGE}</span>
              <span>Bayar via transfer bank atau QRIS</span>
              <span>Biar kami yang antri</span>
            </div>
          ))}
        </div>
      </div>
      <header className="sticky top-0 z-40 border-b-2 border-ink bg-cream/95 backdrop-blur no-print">
        <nav className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:h-20 lg:px-8">
          <Link href="/" aria-label="Shop and Bite beranda" className="shrink-0">
            <Wordmark className="text-2xl lg:text-[1.7rem]" />
          </Link>
          <ul className="hidden items-center gap-1 lg:flex">
            {links.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className={cn(
                    "rounded-md px-3 py-2 font-display text-sm font-bold whitespace-nowrap uppercase transition hover:bg-pink hover:text-ink",
                    isActive(l.href, pathname) && "bg-pink text-ink",
                  )}
                >
                  {l.label}
                </Link>
              </li>
            ))}
            <li>
              <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-md px-3 py-2 font-display text-sm font-bold uppercase transition hover:bg-pink hover:text-ink">
                <InstagramIcon className="size-4" /> Instagram
              </a>
            </li>
          </ul>
          <div className="flex items-center gap-2">
            <Link
              href={customer ? "/account" : loginHref(pathname)}
              aria-label={customer ? "Akun saya" : "Masuk"}
              className="hidden h-11 items-center gap-2 rounded-md border-2 border-ink bg-paper px-2 shadow-hard-sm transition hover:bg-pink-soft sm:flex"
            >
              {customer ? (
                <>
                  <Avatar name={customer.name} className="size-7 text-[11px]" />
                  <span className="max-w-24 truncate pr-1 text-sm font-semibold">{customer.name.split(" ")[0]}</span>
                </>
              ) : (
                <span className="flex items-center gap-1.5 px-1 font-display text-sm font-bold uppercase">
                  <User className="size-4" /> Masuk
                </span>
              )}
            </Link>
            <Link
              href="/cart"
              aria-label={`Keranjang, ${cartCount} item`}
              className="relative grid size-11 place-items-center rounded-md border-2 border-ink bg-paper shadow-hard-sm transition hover:bg-yellow"
            >
              <span key={bump} data-testid="cart-icon" className={cn("inline-block", bump > 0 && "anim-wiggle")}>
                <ShoppingBag className="size-5" />
              </span>
              {cartCount > 0 && (
                <span key={`b${bump}`} className="anim-badge-pop absolute -top-2 -right-2 grid min-w-6 place-items-center rounded-full border-2 border-ink bg-yellow px-1 font-display text-[11px] leading-5 font-bold text-ink">
                  {cartCount}
                </span>
              )}
            </Link>
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              aria-expanded={open}
              aria-label="Buka menu"
              className="grid size-11 place-items-center rounded-md border-2 border-ink bg-pink text-ink lg:hidden"
            >
              <Menu className="size-5" />
            </button>
          </div>
        </nav>
      </header>
      <div className={cn("fixed inset-0 z-50 flex flex-col bg-cream lg:hidden", open ? "visible opacity-100 [transition:opacity_200ms,translate_200ms,visibility_0s]" : "invisible -translate-y-2 opacity-0 [transition:opacity_200ms,translate_200ms,visibility_0s_200ms]")}>
        <div className="flex h-16 items-center justify-between border-b-2 border-ink px-4">
          <Wordmark className="text-2xl" />
          <button type="button" onClick={() => setOpen(false)} aria-label="Tutup menu" className="grid size-11 place-items-center rounded-md border-2 border-ink bg-pink text-ink">
            <X className="size-5" />
          </button>
        </div>
        <div className="grid-pink border-b-2 border-ink px-4 py-5">
          <Link href={customer ? "/account" : loginHref(pathname)} onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-lg border-2 border-ink bg-paper p-3 shadow-hard-sm">
            <Avatar name={customer?.name ?? ""} className="size-11 text-sm" />
            <div className="min-w-0 flex-1">
              <p className="font-display font-bold">{customer ? customer.name : "Masuk dengan Google"}</p>
              <p className="truncate text-xs text-ink/60">{customer ? customer.email : "Biar alamat & pesananmu tersimpan"}</p>
            </div>
            <ArrowUpRight className="size-5" />
          </Link>
        </div>
        <ul className="flex flex-1 flex-col justify-end gap-1 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {links.map((l, i) => (
            <li key={l.href}>
              <Link href={l.href} onClick={() => setOpen(false)} className="flex items-center justify-between border-b-2 border-ink py-4">
                <span className="display text-4xl">
                  <span className="mr-3 align-top font-sans text-sm text-pink-deep">{menuNumber(i)}</span>
                  {l.label}
                </span>
                <ArrowUpRight className="size-6" />
              </Link>
            </li>
          ))}
          <li>
            <a href={INSTAGRAM_URL} target="_blank" rel="noreferrer" className="flex items-center justify-between py-4">
              <span className="display text-4xl">
                <span className="mr-3 align-top font-sans text-sm text-pink-deep">{menuNumber(links.length)}</span>
                @shopandbite
              </span>
              <InstagramIcon className="size-6" />
            </a>
          </li>
        </ul>
      </div>
    </>
  );
}

export function MobileTabBar() {
  const pathname = usePathname();
  const { cartCount, customer } = useStore();
  const bump = useCartBump();
  const tabs = [
    { href: NAV.home.href, label: NAV.home.short, icon: Home, match: (p: string) => p === "/" },
    { href: NAV.restaurants.href, label: NAV.restaurants.short, icon: Store, match: (p: string) => p.startsWith("/restaurants") },
    { href: NAV.cart.href, label: NAV.cart.short, icon: ShoppingBag, match: (p: string) => p.startsWith("/cart") || p.startsWith("/checkout") },
    { href: NAV.orders.href, label: NAV.orders.short, icon: ReceiptText, match: (p: string) => p.startsWith("/account/orders") || p.startsWith("/track") || p.startsWith("/payment") },
    { href: customer ? NAV.account.href : loginHref(pathname), label: NAV.account.short, icon: User, match: (p: string) => p === "/account" || p === "/login" },
  ];
  return (
    <nav aria-label="Navigasi cepat" className="fixed inset-x-0 bottom-0 z-30 border-t-2 border-ink bg-paper pb-[env(safe-area-inset-bottom)] md:hidden no-print">
      <ul className="grid h-16 grid-cols-5">
        {tabs.map(({ href, label, icon: Icon, match }) => {
          const active = match(pathname);
          return (
            <li key={label}>
              <Link href={href} className={cn("relative flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-bold uppercase", active ? "text-pink-deep" : "text-ink/70")}>
                {active && <span className="absolute inset-x-5 top-0 h-1 rounded-b bg-pink-deep" />}
                <span className="relative">
                  <span key={href === "/cart" ? bump : 0} className={cn("inline-block", href === "/cart" && bump > 0 && "anim-wiggle")}>
                    <Icon className="size-5" strokeWidth={active ? 2.6 : 2} />
                  </span>
                  {href === "/cart" && cartCount > 0 && (
                    <span key={`b${bump}`} className="anim-badge-pop absolute -top-1.5 -right-2.5 grid min-w-4 place-items-center rounded-full border border-ink bg-yellow px-1 text-[10px] leading-4 text-ink">{cartCount}</span>
                  )}
                </span>
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
