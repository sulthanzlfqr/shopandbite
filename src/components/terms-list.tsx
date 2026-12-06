import { TERMS } from "@/lib/terms";
import { cn } from "@/lib/format";

export function TermsList({ className }: { className?: string }) {
  return (
    <ol className={cn("space-y-3 text-sm", className)}>
      {TERMS.map((t, i) => (
        <li key={t.title} className="flex gap-3">
          <span className="grid size-7 shrink-0 place-items-center rounded-full border-2 border-ink bg-pink font-display text-xs font-bold">{i + 1}</span>
          <p className="pt-0.5">
            <strong className="font-display">{t.title}</strong> {t.body}
          </p>
        </li>
      ))}
    </ol>
  );
}
