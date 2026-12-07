import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { localSignature, localSignatureValid, localUrl, safeStorageKey } from "./local-sign";

describe("storage lokal untuk test", () => {
  it("tanda tangan valid sampai kedaluwarsa dan terikat ke method serta content-type", () => {
    const sig = localSignature("rahasia", "PUT", "private", "proofs/SNB-1-ABCD/1.jpg", 2000, "image/jpeg");
    const base = { method: "PUT" as const, bucket: "private", key: "proofs/SNB-1-ABCD/1.jpg", expires: 2000, contentType: "image/jpeg", signature: sig };
    assert.equal(localSignatureValid("rahasia", base, 1000), true);
    assert.equal(localSignatureValid("rahasia", base, 3000), false);
    assert.equal(localSignatureValid("rahasia", { ...base, method: "GET" }, 1000), false);
    assert.equal(localSignatureValid("rahasia", { ...base, contentType: "image/png" }, 1000), false);
    assert.equal(localSignatureValid("lain", base, 1000), false);
  });

  it("menolak key yang keluar folder", () => {
    assert.equal(safeStorageKey("proofs/a/1.jpg"), true);
    assert.equal(safeStorageKey("../etc/passwd"), false);
    assert.equal(safeStorageKey("a//b"), false);
    assert.equal(localUrl("public", "reviews/x.jpg"), "/api/dev-storage/public/reviews/x.jpg");
  });
});
