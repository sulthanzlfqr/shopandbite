import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inAppBrowser, loginHref, safeNext } from "./login-next";

describe("balik ke halaman asal setelah login", () => {
  it("next dari link undangan ulasan dipertahankan", () => {
    assert.equal(safeNext("/ulasan/RplehCF0mbS0pThcEvYaDO6_Nj16durKJwLj2WtQRGg"), "/ulasan/RplehCF0mbS0pThcEvYaDO6_Nj16durKJwLj2WtQRGg");
    assert.equal(loginHref("/ulasan/abc_DEF-123"), "/login?next=%2Fulasan%2Fabc_DEF-123");
  });

  it("menolak redirect keluar situs atau balik ke login", () => {
    for (const bad of ["//evil.com", "https://evil.com", "/\\evil.com", "/ulasan\\..\\x", "/login?next=/x", "/admin/orders", "", null]) assert.equal(safeNext(bad), "/account");
    assert.equal(loginHref("/login"), "/login");
    assert.equal(loginHref("/"), "/login");
  });

  it("deteksi browser dalam aplikasi yang memblokir login Google", () => {
    assert.equal(inAppBrowser("Mozilla/5.0 (iPhone) Instagram 300.0"), true);
    assert.equal(inAppBrowser("Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36"), true);
    assert.equal(inAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Version/18.0 Mobile Safari/604.1"), false);
  });
});
