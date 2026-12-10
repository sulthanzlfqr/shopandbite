import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LOGIN_TOUCH_MS, loginSignature, parseLoginStamp, shouldTouchLogin } from "./login-touch";

describe("lastLoginAt ditulis paling sering sekali sehari", () => {
  const sig = loginSignature("a@x.com", "https://img/a.png");

  it("belum pernah atau stamp rusak: tulis", () => {
    assert.equal(shouldTouchLogin(null, sig, 1000), true);
    assert.equal(parseLoginStamp("{rusak"), null);
    assert.equal(parseLoginStamp(JSON.stringify({ at: "x" })), null);
  });

  it("masih di hari yang sama dan profil sama: lewati baca dan tulis", () => {
    const stamp = parseLoginStamp(JSON.stringify({ at: 1000, sig }));
    assert.equal(shouldTouchLogin(stamp, sig, 1000 + LOGIN_TOUCH_MS - 1), false);
  });

  it("lewat sehari, foto/email berubah, atau jam mundur: tulis lagi", () => {
    const stamp = { at: 1000, sig };
    assert.equal(shouldTouchLogin(stamp, sig, 1000 + LOGIN_TOUCH_MS), true);
    assert.equal(shouldTouchLogin(stamp, loginSignature("a@x.com", "https://img/b.png"), 2000), true);
    assert.equal(shouldTouchLogin(stamp, sig, 500), true);
  });
});
