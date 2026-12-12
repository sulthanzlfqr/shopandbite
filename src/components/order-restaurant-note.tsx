import { NotebookPen } from "lucide-react";
import { cn } from "@/lib/format";

export function OrderRestaurantNote({ note, restaurant, className }: { note?: string | null; restaurant?: string; className?: string }) {
  if (!note) return null;
  return (
    <p data-testid="order-restaurant-note" className={cn("mt-1.5 flex items-start gap-1.5 rounded-md border-2 border-ink bg-yellow px-2.5 py-1.5 text-xs font-semibold break-words whitespace-pre-line", className)}>
      <NotebookPen className="mt-px size-3.5 shrink-0" aria-hidden />
      <span className="min-w-0">
        <span className="sr-only">{restaurant ? `Catatan untuk ${restaurant}: ` : "Catatan: "}</span>
        {note}
      </span>
    </p>
  );
}

export function RestaurantNotesBox({ notes, className }: { notes: { orderId: string; customerName: string; note: string }[]; className?: string }) {
  if (!notes.length) return null;
  return (
    <div data-testid="shopping-restaurant-notes" role="note" className={cn("rounded-lg border-2 border-ink bg-yellow p-3 shadow-hard-sm", className)}>
      <p className="flex items-center gap-1.5 font-display text-sm font-bold uppercase">
        <NotebookPen className="size-4 shrink-0" aria-hidden /> Catatan customer ({notes.length})
      </p>
      <ul className="mt-1.5 space-y-1.5 text-sm">
        {notes.map((n) => (
          <li key={n.orderId} className="break-words">
            <span className="font-bold">{n.orderId}</span> <span className="text-ink/70">· {n.customerName}</span>
            <span className="block font-semibold whitespace-pre-line">{n.note}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
