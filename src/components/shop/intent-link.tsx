"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ComponentProps } from "react";

const HOVER_DELAY = 80;

export function IntentLink({ href, onPointerEnter, onPointerLeave, onPointerDown, onFocus, ...props }: Omit<ComponentProps<typeof Link>, "href" | "prefetch"> & { href: string }) {
  const router = useRouter();
  const done = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const prefetch = () => {
    if (done.current) return;
    done.current = true;
    router.prefetch(href);
  };

  return (
    <Link
      {...props}
      href={href}
      prefetch={false}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        if (e.pointerType === "mouse") timer.current = setTimeout(prefetch, HOVER_DELAY);
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        if (timer.current) clearTimeout(timer.current);
      }}
      onPointerDown={(e) => {
        onPointerDown?.(e);
        prefetch();
      }}
      onFocus={(e) => {
        onFocus?.(e);
        prefetch();
      }}
    />
  );
}
