"use client";

import { useEffect } from "react";

export function leaveTarget(href: string, current: string) {
  const next = new URL(href, current);
  const now = new URL(current);
  if (next.origin !== now.origin) return "external";
  if (next.pathname === now.pathname && next.search === now.search) return "same";
  return "internal";
}

export function useLeaveGuard(active: boolean, message: string) {
  useEffect(() => {
    if (!active) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = message;
      return message;
    };
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target instanceof Element ? e.target.closest("a[href]") : null;
      if (!(target instanceof HTMLAnchorElement)) return;
      if (target.target === "_blank" || target.hasAttribute("download")) return;
      if (leaveTarget(target.href, window.location.href) !== "internal") return;
      if (window.confirm(message)) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const key = `${Date.now()}-${Math.random()}`;
    const onGuard = () => (window.history.state as { __leaveGuard?: string } | null)?.__leaveGuard === key;
    const arm = () => window.history.pushState({ __leaveGuard: key }, "", window.location.href);
    let leaving = false;
    const onPopState = () => {
      if (leaving || onGuard()) return;
      if (window.confirm(message)) {
        leaving = true;
        window.history.back();
        return;
      }
      arm();
    };
    arm();
    window.addEventListener("beforeunload", onBeforeUnload);
    window.addEventListener("popstate", onPopState);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
      document.removeEventListener("click", onClick, true);
      if (!leaving && onGuard()) window.history.back();
    };
  }, [active, message]);
}
