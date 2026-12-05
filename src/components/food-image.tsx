"use client";

import { useEffect, useRef, useState } from "react";
import { UtensilsCrossed } from "lucide-react";
import { cn } from "@/lib/format";

type Props = {
  src: string;
  alt: string;
  className?: string;
  priority?: boolean;
  label?: string;
  tone?: string;
};

export function FoodImage({ src, alt, className, priority, label, tone }: Props) {
  const [failed, setFailed] = useState(!src);
  const ref = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el && el.complete && el.naturalWidth === 0) setFailed(true);
  }, [src]);

  if (failed) {
    return (
      <div
        role="img"
        aria-label={alt}
        className={cn(
          "relative flex flex-col items-center justify-center gap-2 overflow-hidden text-ink",
          tone ? "" : "grid-pink",
          className,
        )}
        style={tone ? { backgroundColor: tone } : undefined}
      >
        {tone && <span className="dot-bg absolute inset-0 opacity-50" aria-hidden />}
        <span className="relative grid size-11 place-items-center rounded-full border-2 border-ink bg-paper">
          <UtensilsCrossed className="size-5" strokeWidth={2.2} />
        </span>
        {(label ?? alt) && (
          <span className="relative max-w-[80%] rounded-sm bg-paper/90 px-1.5 py-0.5 text-center font-display text-xs leading-tight font-bold uppercase">
            {label ?? alt}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      ref={ref}
      src={src}
      alt={alt}
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      onError={() => setFailed(true)}
      className={cn("object-cover", className)}
    />
  );
}
