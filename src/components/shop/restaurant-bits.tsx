"use client";

import { flexibleOrdering } from "@/lib/payment-settings";
import { useEffect, useState } from "react";
import { ModifierModal } from "@/components/shop/modifier-modal";
import { selectionLabel } from "@/lib/modifiers";
import { ArrowUpRight, Check, Clock, MapPin, Minus, Plus } from "lucide-react";
import { RollingNumber } from "@/components/motion";
import { InstagramIcon } from "@/components/brand";
import { FoodImage } from "@/components/food-image";
import { IntentLink } from "@/components/shop/intent-link";
import { AvailabilityBadge } from "@/components/ui";
import { getAvailability, isPurchasable, productAvailabilityView } from "@/lib/availability";
import { groupCardFee } from "@/lib/fees";
import { taxBadge } from "@/lib/tax";
import { restaurantBatchLabel } from "@/lib/batch-status";
import { useBatchState } from "@/components/shop/batch-deadline";
import { cn, initials, rupiah } from "@/lib/format";
import { useStore } from "@/lib/store";
import type { Product, Restaurant } from "@/lib/types";

function readable(tone: string) {
  const hex = tone.replace("#", "");
  const n = parseInt(hex.length === 3 ? hex.split("").map((c) => c + c).join("") : hex, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#3D2E36" : "#FFF2D9";
}

export function RestaurantLogo({ restaurant, className }: { restaurant: Restaurant; className?: string }) {
  if (restaurant.logo) {
    return <FoodImage src={restaurant.logo} alt={restaurant.name} label="" className={cn("rounded-full border-2 border-ink", className)} />;
  }
  return (
    <span
      className={cn("grid shrink-0 place-items-center rounded-full border-2 border-ink font-display font-bold", className)}
      style={{ backgroundColor: restaurant.tone, color: readable(restaurant.tone) }}
      aria-hidden
    >
      {initials(restaurant.name)}
    </span>
  );
}

export function RestaurantCover({ restaurant, className, priority, bare }: { restaurant: Restaurant; className?: string; priority?: boolean; bare?: boolean }) {
  if (restaurant.coverImage) {
    return <FoodImage src={restaurant.coverImage} alt={restaurant.name} priority={priority} className={className} />;
  }
  const fg = readable(restaurant.tone);
  return (
    <div className={cn("relative overflow-hidden", className)} style={{ backgroundColor: restaurant.tone }} role="img" aria-label={`Foto ${restaurant.name} menyusul`}>
      <div className="dot-bg absolute inset-0 opacity-60" />
      {!bare && <p className="absolute top-3 left-4 font-display text-[10px] font-bold tracking-[0.2em] uppercase opacity-70" style={{ color: fg }}>Foto toko menyusul</p>}
      {!bare && (
        <div className="absolute inset-0 flex flex-col justify-end p-4 pb-9 sm:pb-10" style={{ color: fg }}>
          <p className="display line-clamp-2 text-[1.75rem] leading-[0.9] break-words opacity-95 sm:text-4xl">{restaurant.name}</p>
        </div>
      )}
    </div>
  );
}

export function RestaurantCard({ restaurant, compact }: { restaurant: Restaurant; compact?: boolean }) {
  const { products, batches, paymentSettings } = useStore();
  const menu = products.filter((p) => p.restaurantId === restaurant.id);
  const buyable = menu.filter((p) => isPurchasable(getAvailability(p, batches, undefined, restaurant, flexibleOrdering(paymentSettings)))).length;
  const preview = (menu.filter((p) => p.popular).length ? menu.filter((p) => p.popular) : menu).slice(0, 2);
  const idleLabel = restaurantBatchLabel(useBatchState());

  return (
    <IntentLink
      href={`/restaurants/${restaurant.slug}`}
      className="group card-lift flex h-full flex-col overflow-hidden rounded-xl border-2 border-ink bg-paper shadow-hard"
    >
      <div className="relative">
        <RestaurantCover restaurant={restaurant} className={cn("w-full border-b-2 border-ink", compact ? "aspect-[16/10]" : "aspect-[16/9]")} />
        <RestaurantLogo restaurant={restaurant} className="absolute -bottom-6 left-4 size-14 text-lg shadow-hard-sm" />

      </div>
      <div className="flex flex-1 flex-col px-4 pt-8 pb-4">
        <div className="flex items-start justify-between gap-2">
          <h3 className="font-display text-xl leading-tight font-bold">{restaurant.name}</h3>
          <ArrowUpRight className="arrow-corner size-5 shrink-0" />
        </div>
        <p className="mt-1 flex flex-wrap items-center gap-x-2 text-xs font-semibold text-ink/60">
          <span className="rounded-full bg-pink-soft px-2 py-0.5 text-ink">{restaurant.category}</span>
          <span className="inline-flex items-center gap-1"><MapPin className="size-3" />{restaurant.location}</span>
        </p>
        <span
          className={cn(
            "mt-2 inline-flex w-fit rounded-full border-2 border-ink px-2.5 py-0.5 text-[11px] font-bold",
            restaurant.isAvailable && buyable > 0 ? "bg-green text-ink" : "bg-paper text-ink/70",
          )}
        >
          {restaurant.isAvailable ? (buyable > 0 ? `${buyable} menu bisa dipesan` : idleLabel) : "Lagi tutup"}
        </span>
        {!compact && <p className="mt-3 line-clamp-2 text-sm text-ink/70">{restaurant.description}</p>}
        {restaurant.instagram && (
          <p className="mt-2 flex items-center gap-1.5 text-xs text-ink/65">
            <InstagramIcon className="size-3.5 shrink-0 text-pink-deep" /> <span className="truncate">Foto lengkap di IG @{restaurant.instagram}</span>
          </p>
        )}
        {preview.length > 0 && (
          <div className="mt-auto pt-4">
            <p className="text-[10px] font-bold tracking-wider text-ink/50 uppercase">Menu pilihan</p>
            <ul className="mt-1.5 space-y-1">
              {preview.map((p) => (
                <li key={p.id} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="truncate">{p.name}</span>
                  <span className="shrink-0 font-semibold tabular-nums">{rupiah(p.price)}{taxBadge(restaurant) && <span className="ml-1 text-[10px] font-semibold text-ink/55">+PPN</span>}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </IntentLink>
  );
}

const ADDED_MS = 1300;

export function MenuItemCard({ product, restaurant }: { product: Product; restaurant?: Restaurant }) {
  const { batches, addToCart, cart, setQty, removeFromCart, paymentSettings, setCartModifiers, cartTotals } = useStore();
  const [picking, setPicking] = useState<"add" | "edit" | null>(null);
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const id = setTimeout(() => setAdded(false), ADDED_MS);
    return () => clearTimeout(id);
  }, [added]);
  const hasModifiers = (product.modifiers?.length ?? 0) > 0;
  const { availability, option, label: optionLabel, canBuy } = productAvailabilityView(product, restaurant, batches, flexibleOrdering(paymentSettings));
  const targetId = option.kind === "batch" ? option.batch.id : "";
  const hint = canBuy ? <p className="mt-1.5 text-[11px] font-semibold text-pink-deep">{optionLabel}</p> : null;
  const inCart = cart.find((c) => c.productId === product.id);
  const groupUsage = product.feeGroupId ? cartTotals.groups.find((g) => g.restaurantId === product.restaurantId && g.groupId === product.feeGroupId) : undefined;
  const fee = groupCardFee(product, restaurant, groupUsage?.qty ?? 0);
  const add = () => {
    if (hasModifiers) return setPicking("add");
    addToCart(product.id, targetId);
    setAdded(true);
  };
  const chosen = inCart && hasModifiers ? selectionLabel(product.modifiers, inCart.modifiers) : "";
  const badge = <AvailabilityBadge value={availability} />;
  const picker = picking && (
    <ModifierModal
      product={product}
      initial={inCart?.modifiers}
      confirmLabel={picking === "add" ? "Tambah" : "Simpan"}
      onClose={() => setPicking(null)}
      onConfirm={(sel) => {
        if (picking === "add") {
          addToCart(product.id, targetId, 1, sel);
          setAdded(true);
        } else setCartModifiers(product.id, sel);
        setPicking(null);
      }}
    />
  );
  const modifierNote = inCart && hasModifiers ? (
    <button type="button" onClick={() => setPicking("edit")} className="mt-1 block min-h-9 text-left text-xs font-semibold underline underline-offset-4">
      {chosen ? `${chosen} · ubah` : "Pilih varian"}
    </button>
  ) : null;

  const control =
    canBuy ? (
      inCart && added ? (
        <span role="status" data-testid="added-to-cart" className="anim-pop-in inline-flex h-12 items-center justify-center gap-1 rounded-md border-2 border-ink bg-green px-1.5 text-center font-display text-[11px] leading-tight font-bold uppercase">
          <Check className="size-4 shrink-0" strokeWidth={3} /> Masuk keranjang
        </span>
      ) : inCart ? (
        <div className="inline-flex items-center overflow-hidden rounded-md border-2 border-ink bg-paper">
          <button type="button" aria-label="Kurangi" onClick={() => (inCart.qty <= 1 ? removeFromCart(product.id) : setQty(product.id, inCart.qty - 1))} className="grid size-11 place-items-center hover:bg-pink-soft">
            <Minus className="size-4" />
          </button>
          <span className="grid min-w-9 place-items-center border-x-2 border-ink font-display font-bold" aria-live="polite"><RollingNumber value={inCart.qty} /></span>
          <button type="button" aria-label="Tambah" onClick={() => setQty(product.id, inCart.qty + 1)} className="grid size-11 place-items-center hover:bg-pink-soft">
            <Plus className="size-4" />
          </button>
        </div>
      ) : (
        <button type="button" onClick={add} className="btn-primary min-h-11 px-3 text-xs">
          <Plus className="size-4" strokeWidth={3} /> <span className="sm:hidden">Tambah</span><span className="hidden sm:inline">Tambah ke Keranjang</span>
        </button>
      )
    ) : (
      <span className="inline-flex min-h-10 items-center gap-1.5 rounded-md border-2 border-dashed border-ink/40 px-2.5 text-[11px] font-semibold text-ink/60">
        <Clock className="size-3.5 shrink-0" />
        {availability === "sold-out" ? "Lagi habis" : optionLabel}
      </span>
    );

  return (
    <article className="flex gap-3.5 py-4 sm:gap-5">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-1.5">
          {badge}
          {product.popular && <span className="rounded-sm border-2 border-ink bg-yellow px-1.5 py-0.5 font-display text-[10px] font-bold uppercase">Favorit</span>}
          {product.isDemo && <span className="text-[10px] font-semibold text-ink/45">contoh menu</span>}
        </div>
        <h3 className="mt-2 font-display text-lg leading-tight font-bold">{product.name}</h3>
        <p className="mt-1 line-clamp-2 text-sm text-ink/65">{product.description}</p>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-2">
          <span className="font-display text-lg font-bold tabular-nums">{rupiah(product.price)}</span>
          {taxBadge(restaurant) && <span data-testid="tax-badge" className="text-[11px] font-semibold text-ink/60">{taxBadge(restaurant)}</span>}
          <span data-testid="card-fee" className="text-xs text-ink/60">{fee.label}{product.unit ? ` · ${product.unit}` : ""}</span>
        </p>
        {fee.hint && <p data-testid="card-fee-hint" className="mt-1 text-[11px] font-semibold text-pink-deep">{fee.hint}</p>}

        {hint}
        {modifierNote}
        {picker}
      </div>
      <div className="flex w-28 shrink-0 flex-col items-end gap-2 sm:w-36">
        <FoodImage src={product.image} alt={product.name} label="" tone={restaurant?.tone} className={cn("aspect-square w-full rounded-lg border-2 border-ink", availability === "sold-out" && "grayscale")} />
        <div className="w-full [&>button]:w-full [&>button]:px-1 [&>div]:w-full [&>div]:justify-between [&>span]:w-full [&>span]:justify-center [&>span]:text-center">
          {canBuy && !inCart ? (
            <button type="button" onClick={add} className="btn-primary min-h-11 w-full px-1 text-xs">
              <Plus className="size-4" strokeWidth={3} /> Tambah
            </button>
          ) : (
            control
          )}
        </div>
      </div>
    </article>
  );
}
