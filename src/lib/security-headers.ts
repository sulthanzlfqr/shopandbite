export type CspEnv = {
  NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?: string;
  NEXT_PUBLIC_R2_PUBLIC_URL?: string;
  R2_ACCOUNT_ID?: string;
  NEXT_PUBLIC_FIREBASE_EMULATOR?: string;
  NEXT_PUBLIC_AUTH_EMULATOR_HOST?: string;
  NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST?: string;
};

function origin(value: string | undefined) {
  const raw = value?.trim();
  if (!raw) return null;
  try {
    const url = new URL(raw.includes("://") ? raw : `https://${raw}`);
    return url.protocol === "https:" || url.protocol === "http:" ? url.origin : null;
  } catch {
    return null;
  }
}

function r2Origins(accountId: string | undefined) {
  const id = accountId?.trim();
  if (!id || !/^[a-z0-9]+$/i.test(id)) return [];
  return [`https://${id}.r2.cloudflarestorage.com`, `https://*.${id}.r2.cloudflarestorage.com`];
}

function emulatorOrigins(env: CspEnv) {
  return [env.NEXT_PUBLIC_AUTH_EMULATOR_HOST || "127.0.0.1:9099", env.NEXT_PUBLIC_FIRESTORE_EMULATOR_HOST || "127.0.0.1:8080"]
    .filter((h) => /^(127\.0\.0\.1|localhost):\d{2,5}$/.test(h))
    .map((h) => `http://${h}`);
}

export function buildCsp(env: CspEnv, isDev: boolean) {
  const authDomain = origin(env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN);
  const publicR2 = origin(env.NEXT_PUBLIC_R2_PUBLIC_URL);
  const r2 = r2Origins(env.R2_ACCOUNT_ID);
  const emulators = env.NEXT_PUBLIC_FIREBASE_EMULATOR === "1" ? emulatorOrigins(env) : [];
  const list = (...items: (string | null | false | undefined)[]) => Array.from(new Set(items.filter((i): i is string => !!i))).join(" ");
  const directives: [string, string][] = [
    ["default-src", "'self'"],
    ["script-src", list("'self'", "'unsafe-inline'", isDev && "'unsafe-eval'", "https://apis.google.com")],
    ["style-src", "'self' 'unsafe-inline'"],
    ["img-src", list("'self'", "data:", "blob:", publicR2, ...r2, "https://*.googleusercontent.com")],
    ["font-src", "'self' data:"],
    ["connect-src", list("'self'", "https://*.googleapis.com", "https://apis.google.com", authDomain, publicR2, ...r2, ...emulators, isDev && "ws:")],
    ["frame-src", list("'self'", authDomain, "https://apis.google.com", ...emulators)],
    ["worker-src", "'self' blob:"],
    ["manifest-src", "'self'"],
    ["media-src", "'self' data: blob:"],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'none'"],
  ];
  return directives.map(([k, v]) => `${k} ${v}`).join("; ");
}

export const PERMISSIONS_POLICY = "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()";

export function securityHeaders(env: CspEnv, isDev: boolean) {
  return [
    { key: "Content-Security-Policy", value: buildCsp(env, isDev) },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
  ];
}
