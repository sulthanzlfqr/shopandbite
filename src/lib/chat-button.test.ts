import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHAT_BUTTON_CLEARANCE, chatButtonLift } from "./chat-button";

describe("tombol chat admin gak nutup konten di mobile", () => {
  it("naik di atas bar keranjang kalau ada isi", () => {
    assert.equal(chatButtonLift("/restaurants/tji-laki", 2), "above-tablet-bar");
    assert.equal(chatButtonLift("/restaurants/tji-laki", 0), "base");
    assert.equal(chatButtonLift("/", 3), "base");
  });

  it("ruang bawah footer cukup buat tab bar 4rem, tombol 3.5rem, dan jarak", () => {
    const rem = Number(CHAT_BUTTON_CLEARANCE.match(/calc\(([\d.]+)rem/)?.[1]);
    assert.ok(rem >= 4 + 3.5 + 1, `cuma ${rem}rem`);
  });
});
