import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  normalizeRotation,
  outputSize,
  productImageUrls,
  restaurantImageUrls,
  scaleToFit,
  staleImageUrls,
  TOO_LARGE_MESSAGE,
  UNSUPPORTED_FORMAT_MESSAGE,
  validateImageFile,
} from "./image-crop";
import { createImageHandlers, imageKeyFromUrl, type ImageRouteDeps } from "./image-routes";

const MB = 1024 * 1024;
const PREFIX = "https://cdn.test/";
const UUID = "0b8f2a3c-1d2e-4f5a-8b9c-0d1e2f3a4b5c";

describe("validasi file foto", () => {
  it("nerima jpeg, png, webp sampai 10 MB", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) {
      assert.equal(validateImageFile({ type, size: 10 * MB, name: "a" }), null, type);
    }
  });

  it("nolak HEIC dan format lain dengan pesan yang sama", () => {
    for (const file of [
      { type: "image/heic", size: MB, name: "IMG_0001.HEIC" },
      { type: "image/heif", size: MB, name: "x.heif" },
      { type: "", size: MB, name: "IMG_0002.heic" },
      { type: "image/gif", size: MB, name: "x.gif" },
      { type: "application/pdf", size: MB, name: "x.pdf" },
    ]) {
      assert.equal(validateImageFile(file), UNSUPPORTED_FORMAT_MESSAGE, file.name);
    }
  });

  it("nolak file di atas 10 MB dan file kosong", () => {
    assert.equal(validateImageFile({ type: "image/jpeg", size: 10 * MB + 1 }), TOO_LARGE_MESSAGE);
    assert.ok(validateImageFile({ type: "image/png", size: 0 }));
  });
});

describe("ukuran hasil crop", () => {
  it("pakai ukuran target kalau fotonya cukup besar", () => {
    assert.deepEqual(outputSize("logo", { width: 900, height: 900 }), { width: 512, height: 512, small: false });
    assert.deepEqual(outputSize("cover", { width: 3200, height: 1800 }), { width: 1600, height: 900, small: false });
    assert.deepEqual(outputSize("menu", { width: 1000, height: 1000 }), { width: 1000, height: 1000, small: false });
  });

  it("gak upscale foto kecil dan kasih tanda peringatan", () => {
    assert.deepEqual(outputSize("menu", { width: 640, height: 640 }), { width: 640, height: 640, small: true });
    assert.deepEqual(outputSize("cover", { width: 800, height: 450 }), { width: 800, height: 450, small: true });
  });

  it("foto asli dikecilin maksimal 4096 px di sisi terpanjang tanpa ngubah rasio", () => {
    assert.deepEqual(scaleToFit(8192, 6144), { width: 4096, height: 3072 });
    assert.deepEqual(scaleToFit(1200, 900), { width: 1200, height: 900 });
  });

  it("rotasi selalu kelipatan 90 di rentang 0 sampai 270", () => {
    assert.equal(normalizeRotation(-90), 270);
    assert.equal(normalizeRotation(360), 0);
    assert.equal(normalizeRotation(450), 90);
  });
});

describe("file lama yang perlu dihapus", () => {
  it("foto lama dan upload yang gak kepakai dihapus, foto yang masih dipakai disimpan", () => {
    const before = ["https://cdn.test/old-crop.webp", "https://cdn.test/old-original.webp"];
    const uploaded = ["https://cdn.test/a.webp", "https://cdn.test/orig.webp", "https://cdn.test/b.webp", "https://cdn.test/orig.webp"];
    const after = ["https://cdn.test/b.webp", "https://cdn.test/orig.webp"];
    assert.deepEqual(staleImageUrls(before, uploaded, after), ["https://cdn.test/old-crop.webp", "https://cdn.test/old-original.webp", "https://cdn.test/a.webp"]);
  });

  it("ngumpulin URL gambar resto dan menu termasuk original", () => {
    assert.deepEqual(
      restaurantImageUrls({ logo: "l", coverImage: "", logoCrop: { originalUrl: "lo", area: { x: 0, y: 0, width: 1, height: 1 }, zoom: 1, rotation: 0 }, coverCrop: null }),
      ["l", "lo"],
    );
    assert.deepEqual(productImageUrls({ image: "m", imageCrop: undefined }), ["m"]);
  });
});

describe("key R2 yang boleh dikelola", () => {
  it("cuma file upload admin di bucket publik", () => {
    assert.equal(imageKeyFromUrl(`${PREFIX}images/logo/${UUID}.webp`, PREFIX), `images/logo/${UUID}.webp`);
    assert.equal(imageKeyFromUrl(`${PREFIX}images/menu/original/${UUID}.png`, PREFIX), `images/menu/original/${UUID}.png`);
    assert.equal(imageKeyFromUrl(`${PREFIX}restaurants/r-abc/cover-1733450000000.jpg`, PREFIX), "restaurants/r-abc/cover-1733450000000.jpg");
    assert.equal(imageKeyFromUrl(`${PREFIX}settings/qris-1733450000000.png`, PREFIX), null);
    assert.equal(imageKeyFromUrl(`${PREFIX}images/logo/../../settings/x.webp`, PREFIX), null);
    assert.equal(imageKeyFromUrl(`https://evil.test/images/logo/${UUID}.webp`, PREFIX), null);
    assert.equal(imageKeyFromUrl(42, PREFIX), null);
  });
});

type Call = { key: string; contentType?: string; size?: number };

function setup(token: Record<string, unknown> | null, referenced: string[] = []) {
  const presigned: Call[] = [];
  const removed: string[] = [];
  const deps: ImageRouteDeps = {
    verify: async () => token,
    presign: async (key, contentType, size) => {
      presigned.push({ key, contentType, size });
      return `https://r2.test/put/${key}`;
    },
    publicPrefix: () => PREFIX,
    newId: () => UUID,
    isReferenced: async (url) => referenced.includes(url),
    remove: async (key) => {
      removed.push(key);
      return true;
    },
  };
  return { handlers: createImageHandlers(deps), presigned, removed };
}

const req = (method: string, body: unknown) => new Request("http://localhost/api/admin/images", { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
const upload = (patch: Record<string, unknown> = {}) => req("POST", { kind: "menu", variant: "crop", contentType: "image/webp", size: 200_000, ...patch });

describe("route upload foto admin", () => {
  it("nolak yang belum login (401) dan customer biasa (403)", async () => {
    const anon = setup(null);
    assert.equal((await anon.handlers.POST(upload())).status, 401);
    assert.equal((await anon.handlers.DELETE(req("DELETE", { urls: [`${PREFIX}images/menu/${UUID}.webp`] }))).status, 401);
    const customer = setup({ uid: "u1" });
    assert.equal((await customer.handlers.POST(upload())).status, 403);
    assert.equal((await customer.handlers.DELETE(req("DELETE", { urls: [`${PREFIX}images/menu/${UUID}.webp`] }))).status, 403);
    const fake = setup({ uid: "u1", admin: "true" });
    assert.equal((await fake.handlers.POST(upload())).status, 403);
    assert.equal(customer.presigned.length + fake.presigned.length + customer.removed.length, 0);
  });

  it("admin dapat presigned URL dengan nama file id unik", async () => {
    const { handlers, presigned } = setup({ uid: "a", admin: true });
    const res = await handlers.POST(upload({ name: "foto-asli.jpg" }));
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.key, `images/menu/${UUID}.webp`);
    assert.equal(data.publicUrl, `${PREFIX}images/menu/${UUID}.webp`);
    assert.deepEqual(presigned, [{ key: `images/menu/${UUID}.webp`, contentType: "image/webp", size: 200_000 }]);

    const orig = await handlers.POST(upload({ kind: "logo", variant: "original", contentType: "image/png", size: 9 * MB }));
    assert.equal((await orig.json()).key, `images/logo/original/${UUID}.png`);
  });

  it("batasi content-type dan ukuran di server", async () => {
    const { handlers, presigned } = setup({ uid: "a", admin: true });
    const bad = [
      upload({ contentType: "image/heic" }),
      upload({ contentType: "image/png" }),
      upload({ contentType: "text/html" }),
      upload({ variant: "original", contentType: "image/svg+xml" }),
      upload({ size: 4 * MB + 1 }),
      upload({ variant: "original", contentType: "image/jpeg", size: 10 * MB + 1 }),
      upload({ size: -1 }),
      upload({ size: 1.5 }),
      upload({ kind: "qris" }),
      upload({ variant: "raw" }),
    ];
    for (const r of bad) assert.equal((await handlers.POST(r)).status, 400);
    assert.equal(presigned.length, 0);
  });

  it("hapus file lama cuma kalau gak dipakai dokumen lain", async () => {
    const used = `${PREFIX}images/cover/original/${UUID}.webp`;
    const unused = `${PREFIX}images/cover/${UUID}.webp`;
    const foreign = `${PREFIX}settings/qris-1733450000000.png`;
    const { handlers, removed } = setup({ uid: "a", admin: true }, [used]);
    const res = await handlers.DELETE(req("DELETE", { urls: [used, unused, foreign, unused] }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { deleted: [unused], kept: [used], skipped: [foreign] });
    assert.deepEqual(removed, [`images/cover/${UUID}.webp`]);
  });

  it("nolak request hapus yang kosong atau kebanyakan", async () => {
    const { handlers } = setup({ uid: "a", admin: true });
    assert.equal((await handlers.DELETE(req("DELETE", { urls: [] }))).status, 400);
    assert.equal((await handlers.DELETE(req("DELETE", { urls: Array.from({ length: 13 }, (_, i) => `${PREFIX}x${i}`) }))).status, 400);
  });
});
