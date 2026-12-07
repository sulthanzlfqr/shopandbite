export type ChatButtonLift = "base" | "above-tablet-bar";

export function chatButtonLift(pathname: string, cartCount: number): ChatButtonLift {
  if (cartCount > 0 && (pathname === "/cart" || pathname.startsWith("/restaurants/"))) return "above-tablet-bar";
  return "base";
}

export const CHAT_BUTTON_POSITION: Record<ChatButtonLift, string> = {
  base: "bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-6",
  "above-tablet-bar": "bottom-[calc(9.5rem+env(safe-area-inset-bottom))] md:bottom-24 lg:bottom-6",
};

export const CHAT_BUTTON_CLEARANCE = "pb-[calc(9.5rem+env(safe-area-inset-bottom))] md:pb-10";
