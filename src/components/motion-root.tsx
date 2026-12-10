"use client";

import { useEffect } from "react";

export function MotionRoot() {
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => {
      if (document.hidden) root.dataset.tab = "hidden";
      else delete root.dataset.tab;
    };
    const noop = () => {};
    sync();
    document.addEventListener("visibilitychange", sync);
    document.addEventListener("touchstart", noop, { passive: true });
    return () => {
      document.removeEventListener("visibilitychange", sync);
      document.removeEventListener("touchstart", noop);
    };
  }, []);
  return null;
}
