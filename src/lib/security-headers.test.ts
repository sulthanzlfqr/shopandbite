import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { buildCsp, securityHeaders } from "./security-headers";
import { siteUrl } from "./site-url";

const env = { NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN: "demo.firebaseapp.com", NEXT_PUBLIC_R2_PUBLIC_URL: "https://cdn.test/assets/", R2_ACCOUNT_ID: "abc123" };

function directive(csp: string, name: string) {
  return csp.split("; ").find((d) => d.startsWith(`${name} `))?.slice(name.length + 1).split(" ") ?? [];
}

describe("CSP", () => {
  it("frame-ancestors none dan object-src none", () => {
    const csp = buildCsp(env, false);
    assert.deepEqual(directive(csp, "frame-ancestors"), ["'none'"]);
    assert.deepEqual(directive(csp, "object-src"), ["'none'"]);
  });

  it("izinkan Google login, Firebase, dan R2 dari env", () => {
    const csp = buildCsp(env, false);
    assert.ok(directive(csp, "script-src").includes("https://apis.google.com"));
    assert.ok(directive(csp, "frame-src").includes("https://demo.firebaseapp.com"));
    assert.ok(directive(csp, "connect-src").includes("https://*.googleapis.com"));
    assert.ok(directive(csp, "connect-src").includes("https://*.abc123.r2.cloudflarestorage.com"));
    assert.ok(directive(csp, "img-src").includes("https://cdn.test"));
    assert.ok(directive(csp, "img-src").includes("blob:"));
  });

  it("unsafe-eval cuma di dev", () => {
    assert.ok(!directive(buildCsp(env, false), "script-src").includes("'unsafe-eval'"));
    assert.ok(directive(buildCsp(env, true), "script-src").includes("'unsafe-eval'"));
  });

  it("env kosong atau aneh gak bikin CSP rusak", () => {
    const csp = buildCsp({ R2_ACCOUNT_ID: "abc; script-src *", NEXT_PUBLIC_R2_PUBLIC_URL: "javascript:alert(1)" }, false);
    assert.ok(!csp.includes("javascript:"));
    assert.ok(!csp.includes("script-src *"));
    assert.ok(!csp.includes("undefined"));
  });

  it("header keamanan lengkap", () => {
    const keys = securityHeaders(env, false).map((h) => h.key);
    assert.deepEqual(keys, ["Content-Security-Policy", "Referrer-Policy", "X-Content-Type-Options", "X-Frame-Options", "Permissions-Policy"]);
  });

  it("siteUrl buang garis miring akhir", () => {
    assert.equal(siteUrl("https://shopandbite.test/"), "https://shopandbite.test");
    assert.equal(siteUrl(""), "http://localhost:3000");
  });
});

describe("CSP emulator", () => {
  it("cuma tambah origin emulator lokal kalau mode emulator aktif", () => {
    const off = buildCsp(env, false);
    assert.ok(!off.includes("127.0.0.1"));
    const on = buildCsp({ ...env, NEXT_PUBLIC_FIREBASE_EMULATOR: "1", NEXT_PUBLIC_AUTH_EMULATOR_HOST: "evil.com:9099" }, false);
    assert.ok(!on.includes("evil.com"));
    assert.ok(on.includes("http://127.0.0.1:8080"));
  });
});
