export const LOGIN_TOUCH_MS = 24 * 60 * 60 * 1000;

export type LoginStamp = { at: number; sig: string };

export function loginSignature(email: string | null | undefined, photoURL: string | null | undefined) {
  return `${email ?? ""}|${photoURL ?? ""}`;
}

export function parseLoginStamp(raw: string | null): LoginStamp | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<LoginStamp>;
    return typeof v.at === "number" && typeof v.sig === "string" ? { at: v.at, sig: v.sig } : null;
  } catch {
    return null;
  }
}

export function shouldTouchLogin(stamp: LoginStamp | null, sig: string, now: number) {
  return !stamp || stamp.sig !== sig || now - stamp.at >= LOGIN_TOUCH_MS || stamp.at > now;
}
