"use client";

import { MAX_RESTAURANT_NOTE, noteLength, RESTAURANT_NOTE_PLACEHOLDER, restaurantNoteLabel } from "@/lib/restaurant-notes";
import { cn } from "@/lib/format";
import { useStore } from "@/lib/store";

export function RestaurantNoteField({ restaurantId, restaurantName, className }: { restaurantId: string; restaurantName: string; className?: string }) {
  const { cartNotes, setCartNote } = useStore();
  const value = cartNotes[restaurantId] ?? "";
  const id = `note-${restaurantId}`;
  const used = noteLength(value);
  return (
    <div className={className} data-testid="restaurant-note">
      <label htmlFor={id} className="label text-[11px]">
        {restaurantNoteLabel(restaurantName)} <span className="font-normal normal-case text-ink/55">(opsional)</span>
      </label>
      <textarea
        id={id}
        rows={2}
        className="input py-2.5 text-sm"
        value={value}
        placeholder={RESTAURANT_NOTE_PLACEHOLDER}
        aria-describedby={`${id}-count`}
        onChange={(e) => setCartNote(restaurantId, e.target.value)}
      />
      <p id={`${id}-count`} aria-live="polite" className={cn("mt-1 text-right text-[11px] tabular-nums text-ink/55", used >= MAX_RESTAURANT_NOTE && "font-semibold text-pink-deep")}>
        {used}/{MAX_RESTAURANT_NOTE}
      </p>
    </div>
  );
}
