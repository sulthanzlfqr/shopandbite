"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { ArrowRight } from "lucide-react";
import { RatingSummary, ReviewCard } from "@/components/shop/review-bits";
import { SectionHeading } from "@/components/ui";
import { prefersReducedMotion, stagger, useReveal } from "@/lib/motion";
import type { Review, ReviewStats } from "@/lib/types";

const SPEED_PX_PER_SEC = 26;
const RESUME_AFTER_TOUCH_MS = 2500;
const HOLD_AT_END_MS = 1800;

function useAutoScroll<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    let raf = 0;
    let last = 0;
    let pos = el.scrollLeft;
    let holdUntil = 0;
    let hovered = false;
    let focused = false;
    let touchUntil = 0;
    let visible = false;

    const step = (t: number) => {
      raf = requestAnimationFrame(step);
      const dt = last ? Math.min(64, t - last) : 0;
      last = t;
      if (hovered || focused || document.hidden || t < holdUntil || Date.now() < touchUntil) return;
      const max = el.scrollWidth - el.clientWidth;
      if (max <= 1) return;
      if (Math.abs(el.scrollLeft - Math.round(pos)) > 2) pos = el.scrollLeft;
      if (pos >= max - 1) {
        holdUntil = t + HOLD_AT_END_MS;
        pos = 0;
        el.scrollTo({ left: 0, behavior: "smooth" });
        return;
      }
      pos = Math.min(max, pos + (SPEED_PX_PER_SEC * dt) / 1000);
      el.scrollLeft = Math.round(pos);
    };
    const start = () => {
      if (raf) return;
      last = 0;
      pos = el.scrollLeft;
      raf = requestAnimationFrame(step);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
    };
    const io = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
      if (visible) start();
      else stop();
    });
    const enter = (e: PointerEvent) => {
      if (e.pointerType === "mouse") hovered = true;
    };
    const leave = (e: PointerEvent) => {
      if (e.pointerType === "mouse") hovered = false;
    };
    const touch = () => {
      touchUntil = Date.now() + RESUME_AFTER_TOUCH_MS;
    };
    const focusIn = () => {
      focused = true;
    };
    const focusOut = () => {
      focused = false;
    };
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("touchstart", touch, { passive: true });
    el.addEventListener("touchmove", touch, { passive: true });
    el.addEventListener("wheel", touch, { passive: true });
    el.addEventListener("focusin", focusIn);
    el.addEventListener("focusout", focusOut);
    io.observe(el);
    return () => {
      stop();
      io.disconnect();
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("touchstart", touch);
      el.removeEventListener("touchmove", touch);
      el.removeEventListener("wheel", touch);
      el.removeEventListener("focusin", focusIn);
      el.removeEventListener("focusout", focusOut);
    };
  }, []);
  return ref;
}

export function HomeReviews({ reviews, stats }: { reviews: Review[]; stats: ReviewStats }) {
  const sectionRef = useReveal<HTMLElement>();
  const trackRef = useAutoScroll<HTMLDivElement>();
  if (!reviews.length || stats.count === 0) return null;
  return (
    <section ref={sectionRef} className="border-b-2 border-ink bg-cream py-16 lg:py-24">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <SectionHeading
          className="reveal-item"
          kicker="Ulasan pelanggan"
          title={<>Kata mereka yang <span className="text-pink-deep">udah jajan</span></>}
          action={
            <Link href="/ulasan" className="btn-ghost btn-sm min-h-11">
              Lihat semua ulasan <ArrowRight className="size-4" />
            </Link>
          }
        />
        <div className="reveal-item mt-8">
          <RatingSummary stats={stats} animate />
        </div>
        <div
          ref={trackRef}
          role="region"
          aria-label="Ulasan pelanggan, bisa digeser"
          tabIndex={0}
          data-testid="home-review-track"
          className="no-scrollbar -mx-4 mt-8 flex gap-4 overflow-x-auto overscroll-x-contain px-4 pt-1 pb-3 sm:-mx-6 sm:px-6 lg:-mx-8 lg:px-8"
        >
          {reviews.map((r, i) => (
            <div key={r.id} style={stagger(i + 2)} className="reveal-item w-[85%] max-w-sm shrink-0 sm:w-[calc(50%-0.5rem)] sm:max-w-none lg:w-[calc(33.333%-0.667rem)]">
              <ReviewCard review={r} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
