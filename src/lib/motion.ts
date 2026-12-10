"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { cartBumpCount, subscribeCartBump } from "./cart-bump";

export function prefersReducedMotion() {
  return typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
}

export function inViewport(el: Element) {
  const r = el.getBoundingClientRect();
  return r.width + r.height > 0 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
}

export function stagger(i: number): CSSProperties {
  return { "--i": i } as CSSProperties;
}

export function useInView<T extends Element>({ once = true, rootMargin = "0px" }: { once?: boolean; rootMargin?: string } = {}) {
  const ref = useRef<T>(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(
      (entries) => {
        const hit = entries.some((e) => e.isIntersecting);
        setInView(hit);
        if (hit && once) io.disconnect();
      },
      { rootMargin },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [once, rootMargin]);
  return [ref, inView] as const;
}

export function useReveal<T extends HTMLElement>(rootMargin = "0px 0px -10% 0px") {
  const ref = useRef<T>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || prefersReducedMotion() || typeof IntersectionObserver === "undefined") return;
    const items = Array.from(root.querySelectorAll<HTMLElement>(".reveal-item")).filter((el) => !el.dataset.reveal && !inViewport(el));
    if (!items.length) return;
    const order = new Map(items.map((el, i) => [el, i]));
    const io = new IntersectionObserver(
      (entries) => {
        const hits = entries.filter((e) => e.isIntersecting).map((e) => e.target as HTMLElement);
        hits.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
        hits.forEach((el, k) => {
          el.style.setProperty("--i", String(k));
          el.dataset.reveal = "in";
          io.unobserve(el);
        });
      },
      { rootMargin },
    );
    for (const el of items) {
      el.dataset.reveal = "hidden";
      io.observe(el);
    }
    return () => {
      io.disconnect();
      for (const el of items) if (el.dataset.reveal === "hidden") delete el.dataset.reveal;
    };
  }, [rootMargin]);
  return ref;
}

export function useLoopPause<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) delete el.dataset.offscreen;
        else el.dataset.offscreen = "";
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return ref;
}

export function useCartBump() {
  return useSyncExternalStore(subscribeCartBump, cartBumpCount, () => 0);
}

function subscribeSecond(callback: () => void) {
  const id = setInterval(() => {
    if (!document.hidden) callback();
  }, 1000);
  const onVisible = () => {
    if (!document.hidden) callback();
  };
  document.addEventListener("visibilitychange", onVisible);
  return () => {
    clearInterval(id);
    document.removeEventListener("visibilitychange", onVisible);
  };
}

const secondNow = () => Math.floor(Date.now() / 1000) * 1000;

export function useSecondNow() {
  return useSyncExternalStore(subscribeSecond, secondNow, () => 0);
}

export function useArrivals(ids: readonly string[], ready: boolean) {
  const [base, setBase] = useState<Set<string> | null>(null);
  if (ready && base === null) setBase(new Set(ids));
  return (id: string) => base !== null && !base.has(id);
}
