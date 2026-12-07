import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inlineFilePath, nextPrivateImageStep, wantsInlineFile } from "./private-file";

describe("pratinjau file privat admin", () => {
  it("path inline nambah as=file dengan pemisah yang benar", () => {
    assert.equal(inlineFilePath("/api/orders/SNB-1-ABCD/proof-url"), "/api/orders/SNB-1-ABCD/proof-url?as=file");
    assert.equal(inlineFilePath("/api/admin/shopping/b1?restaurant=r1"), "/api/admin/shopping/b1?restaurant=r1&as=file");
    assert.equal(wantsInlineFile("http://x/api/a?restaurant=r1&as=file"), true);
    assert.equal(wantsInlineFile("http://x/api/a"), false);
  });

  it("kalau file kebesaran atau server error, coba presigned URL; 404/403 langsung gagal dengan pesan", () => {
    assert.equal(nextPrivateImageStep("file", null), "file");
    assert.equal(nextPrivateImageStep("file", { status: 413 }), "url");
    assert.equal(nextPrivateImageStep("file", { status: 502 }), "url");
    assert.equal(nextPrivateImageStep("file", { status: 404 }), "failed");
    assert.equal(nextPrivateImageStep("url", { status: 0 }), "failed");
  });
});
