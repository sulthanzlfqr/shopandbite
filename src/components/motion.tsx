"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { cn } from "@/lib/format";
import { inViewport, prefersReducedMotion, useLoopPause } from "@/lib/motion";
import { clearCelebrate, countFrame, sessionStore, shouldCelebrate } from "@/lib/motion-utils";

export function CountUp({ value, decimals = 0, duration = 900, className }: { value: number; decimals?: number; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const final = value.toFixed(decimals);
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || inViewport(el) || typeof IntersectionObserver === "undefined") return;
    let raf = 0;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        const start = performance.now();
        const tick = (t: number) => {
          const p = (t - start) / duration;
          setShown(p >= 1 ? null : countFrame(value, p, decimals));
          if (p < 1) raf = requestAnimationFrame(tick);
        };
        setShown(countFrame(value, 0, decimals));
        raf = requestAnimationFrame(tick);
      },
      { rootMargin: "0px 0px -10% 0px" },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [value, decimals, duration]);
  return (
    <span ref={ref} className={cn("inline-block text-right tabular-nums", className)} style={{ minWidth: `${final.replace(/\D/g, "").length}ch` }}>
      {shown ?? final}
    </span>
  );
}

export function FlipDigits({ value, className, cellClassName }: { value: string; className?: string; cellClassName?: string }) {
  return (
    <span className={cn("inline-flex tabular-nums", className)}>
      <span className="sr-only">{value}</span>
      {value.split("").map((ch, i) => (
        <span key={i} aria-hidden className={cn("flip-cell", cellClassName)}>
          <span key={ch} className="anim-flip">
            {ch}
          </span>
        </span>
      ))}
    </span>
  );
}

export function RollingNumber({ value, className }: { value: number; className?: string }) {
  const [prev, setPrev] = useState(value);
  const [dir, setDir] = useState<0 | 1 | -1>(0);
  if (prev !== value) {
    setDir(value > prev ? 1 : -1);
    setPrev(value);
  }
  return (
    <span className={cn("roll-cell tabular-nums", className)}>
      <span key={value} className={dir === 1 ? "anim-roll-up" : dir === -1 ? "anim-roll-down" : undefined}>
        {value}
      </span>
    </span>
  );
}

export function BumpOnIncrease({ value, className, label }: { value: number; className?: string; label?: string }) {
  const [prev, setPrev] = useState(value);
  const [n, setN] = useState(0);
  if (prev !== value) {
    if (value > prev) setN((x) => x + 1);
    setPrev(value);
  }
  return (
    <span key={n} aria-label={label} className={cn(className, n > 0 && "anim-badge-pop")}>
      {value}
    </span>
  );
}

export function DrawnCheck({ className, animate = true, strokeWidth = 3 }: { className?: string; animate?: boolean; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M5 12.5l4.5 4.5L19 7.5" pathLength={1} className={animate ? "anim-draw-check" : undefined} />
    </svg>
  );
}

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden className={cn("skeleton loop rounded-lg", className)} style={style} />;
}

export function PageSkeleton({ className, testId }: { className?: string; testId?: string }) {
  return (
    <div role="status" aria-busy="true" data-testid={testId} className={cn("h-[70vh] overflow-hidden", className)}>
      <span className="sr-only">Memuat...</span>
      <div className="mx-auto max-w-6xl px-4 pt-8 sm:px-6 lg:px-8">
        <Skeleton className="h-3.5 w-28 rounded-full" />
        <Skeleton className="mt-4 h-12 w-3/4 max-w-lg sm:h-16" />
        <div className="mt-8 grid gap-6 lg:grid-cols-[1.1fr_1fr]">
          <div className="space-y-4">
            <Skeleton className="h-40 rounded-2xl" />
            <Skeleton className="h-28 rounded-2xl" />
          </div>
          <Skeleton className="hidden h-72 rounded-2xl lg:block" />
        </div>
      </div>
    </div>
  );
}

const FALLBACK_COLORS = ["#f7a8c9", "#f28ab8", "#ffe08a", "#bde8cb", "#fde3ee", "#fff3c4"];

function paletteColors() {
  const css = getComputedStyle(document.documentElement);
  const picked = ["--color-pink", "--color-pink-strong", "--color-yellow", "--color-green", "--color-pink-soft", "--color-yellow-strong"].map((v) => css.getPropertyValue(v).trim()).filter(Boolean);
  return picked.length >= 3 ? picked : FALLBACK_COLORS;
}

export function Confetti({ pieces = 110, duration = 1900 }: { pieces?: number; duration?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx || prefersReducedMotion()) {
      canvas.style.display = "none";
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.scale(dpr, dpr);
    const colors = paletteColors();
    const parts = Array.from({ length: pieces }, (_, i) => {
      const left = i % 2 === 0;
      return {
        x: left ? w * 0.05 : w * 0.95,
        y: h * 0.75,
        vx: (left ? 1 : -1) * (2.5 + Math.random() * 6.5),
        vy: -(9 + Math.random() * 8),
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 0.35,
        s: 6 + Math.random() * 6,
        c: colors[i % colors.length],
        round: Math.random() < 0.3,
      };
    });
    const start = performance.now();
    let raf = 0;
    const draw = (t: number) => {
      const elapsed = t - start;
      ctx.clearRect(0, 0, w, h);
      if (elapsed >= duration) {
        canvas.style.display = "none";
        return;
      }
      ctx.globalAlpha = Math.min(1, (duration - elapsed) / 450);
      for (const p of parts) {
        p.vy += 0.32;
        p.vx *= 0.985;
        p.x += p.vx;
        p.y += p.vy;
        p.r += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.r);
        ctx.fillStyle = p.c;
        ctx.strokeStyle = "#3d2e36";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (p.round) ctx.arc(0, 0, p.s / 2, 0, Math.PI * 2);
        else ctx.rect(-p.s / 2, -p.s / 3, p.s, (p.s * 2) / 3);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [pieces, duration]);
  return <canvas ref={ref} aria-hidden data-testid="confetti" className="pointer-events-none fixed inset-0 z-[80] h-full w-full no-print" />;
}

export function Celebrate({ orderId }: { orderId: string }) {
  const [show] = useState(() => shouldCelebrate(sessionStore(), orderId));
  useEffect(() => {
    if (show) clearCelebrate(sessionStore());
  }, [show]);
  return show ? <Confetti /> : null;
}

export function LiveDot({ className, tone = "bg-pink-deep" }: { className?: string; tone?: string }) {
  const ref = useLoopPause<HTMLSpanElement>();
  return (
    <span ref={ref} aria-hidden className={cn("relative flex size-2.5 shrink-0", className)}>
      <span className={cn("loop loop-ping absolute inline-flex size-full rounded-full opacity-60", tone)} />
      <span className={cn("relative inline-flex size-full rounded-full", tone)} />
    </span>
  );
}
