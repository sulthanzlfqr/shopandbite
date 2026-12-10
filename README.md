# Shop and Bite · UI/UX Prototype v1.1

Frontend prototype untuk Shop and Bite, jastip food hunting Bandung. Semua data mock + localStorage, tanpa backend, tanpa API key.

## Stack

- Next.js 16 (App Router, Cache Components) + TypeScript
- Tailwind CSS v4
- Lucide React
- Font lokal via `@fontsource-variable` (Space Grotesk + Plus Jakarta Sans), jadi tidak butuh Google Fonts saat build

## Menjalankan

```bash
npm install
npm run dev
```

Buka http://localhost:3000

Production build:

```bash
npm run build
npm start
```

## Routes

Customer: `/`, `/restaurants`, `/restaurants/[slug]`, `/cart`, `/checkout`, `/payment?order=ID`, `/login`, `/account`, `/account/orders`, `/account/orders/[id]`, `/track`, `/request`, `/ulasan`, `/u/[token]` (link undangan; `/ulasan/[token]` lama redirect ke sini)

Owner: `/admin/login` (password bebas, min. 4 karakter), `/admin/dashboard`, `/admin/orders`, `/admin/restaurants`, `/admin/menu`, `/admin/batches`, `/admin/shopping-list`, `/admin/finance`, `/admin/vouchers`, `/admin/requests`, `/admin/reviews`

Akun demo customer: klik "Lanjut dengan Google" → pilih Nadia Putri (sudah punya 2 alamat & riwayat pesanan).

Demo tracking: Order ID `SNB-13-S7PR`, 4 digit WA `0099`.

## Struktur

```
src/
  app/(shop)/          halaman customer + layout navbar/footer/tab bar
  app/admin/(panel)/   halaman owner + AdminShell
  app/admin/login/
  components/          brand, ui primitives, food-image, qr placeholder
  components/shop/     navbar, footer, product-card, page components
  components/admin/    admin-shell (sidebar, modal, stat card), orders manager
  lib/                 types, mock-data, store (context + localStorage), availability, format
```

State seluruh app ada di `src/lib/store.tsx` dan disimpan di localStorage key `shopandbite-prototype-v1`. Tombol "Reset data demo" di sidebar admin mengembalikan data awal.

## Catatan

- Foto produk dari Unsplash. Kalau gagal load (offline), otomatis diganti placeholder bergaris dengan nama produk.
- Pembayaran cuma transfer bank atau QRIS. Rekening dan gambar QRIS diatur di `/admin/payments` (Firestore `settings/public.bankAccounts` dan `qrisImageUrl`, gambar QRIS di R2 bucket publik). Rekening default untuk seed ada di `src/lib/config.ts`.
- Bukti bayar wajib di-upload di website (R2 private). WhatsApp cuma buat konfirmasi pesanan dan cadangan kalau upload gagal.
- Logo, cover resto, dan foto menu di-crop di browser sebelum upload (logo 512×512 bulat, cover 1600×900, menu 1000×1000, WebP 0.85). File original disimpan di `images/<jenis>/original/` beserta data crop (`logoCrop`, `coverCrop`, `imageCrop`) supaya bisa diatur ulang. Upload dan hapus lewat `/api/admin/images` (khusus admin); file lama baru dihapus kalau gak dipakai dokumen lain.
- Ongkir gak masuk total, dibayar customer langsung ke kurir.
- Teks ketentuan jastip ada di `src/lib/terms.ts` (`TERMS_VERSION`). Order baru wajib setuju ketentuan versi terbaru.
- Login Google masih mock di `src/lib/auth.ts` (interface `AuthProvider`), tinggal diganti implementasi Firebase Auth.
- Menu resto masih contoh (`isDemo: true`) dan ditandai di UI. Ganti lewat `/admin/menu`.

## Pra-cek bukti bayar (Google Gemini)

Setelah customer upload bukti bayar, server membaca gambarnya pakai Gemini API lalu mencocokkan hasilnya dengan order (nominal, nama penerima, waktu bayar, nomor referensi, dan duplikat gambar). Hasilnya cuma pra-cek buat bantu admin. Status Lunas tetap hanya bisa diubah admin lewat tombol "Setujui, tandai lunas".

Env (server only, jangan pakai prefix `NEXT_PUBLIC_`):

- `GEMINI_API_KEY`: API key Gemini. Kalau kosong, pra-cek otomatis nonaktif dan semua bukti masuk status "Perlu dicek". App tetap jalan normal.
- `GEMINI_MODEL`: opsional, default `gemini-3.1-flash-lite`.

Cara dapat key:

1. Buka [Google AI Studio](https://aistudio.google.com/), login pakai akun Google.
2. Klik **Get API key** → **Create API key**, pilih atau buat project Google Cloud.
3. Salin key ke `.env.local` (lokal) dan ke Environment Variables di Vercel.

Catatan free tier: di free tier, data yang dikirim ke Gemini (gambar bukti yang sudah dikecilkan dan dihapus metadatanya) bisa dipakai Google untuk meningkatkan produknya. Free tier juga punya batas request per menit/hari. Kalau kena limit, bukti ditandai "Gak kebaca" dengan alasan "Pra-cek lagi penuh, cek manual", dan admin bisa klik "Cek ulang" nanti.

Pindah ke paid tier: aktifkan billing di project Google Cloud, buat API key dari project itu, lalu cukup ganti nilai `GEMINI_API_KEY`. Gak ada perubahan kode.

Daftar nama penerima (merchant GoPay/DANA Bisnis, nama rekening) diatur di `/admin/settings` dan disimpan di Firestore `settings/payment.paymentRecipientNames`.

Mode belanja ada di `/admin/shopping/<batchId>` (link dari Batches dan Shopping List). "Mulai belanja" mengubah order lunas di batch jadi `shopping`, "Selesai belanja" mengubah order `shopping` jadi status berikutnya di `ORDER_FLOW` (`ready-to-ship`). Progres belanja disimpan di Firestore `shopping/<batchId>` (`items.<productId>.bought/done`, ditulis per field sehingga beberapa orang bisa belanja bareng, tetap jalan offline lewat cache IndexedDB di halaman admin). Total belanja aktual per resto masuk `expenses/shopping-<batchId>-<restaurantId>` (id tetap, jadi edit gak dobel), foto struk di R2 private `receipts/`.

Label & nota packing dicetak dari `/admin/print?batch=<id>` atau `/admin/print?order=<id>` (format 100×150 mm, A6, A4 isi 4). Setelah klik Cetak, order ditandai `printedAt`.

Semua perubahan dokumen order lewat route handler + Admin SDK; rules Firestore menolak tulis order dari client.

Koleksi Firestore yang dipakai server (gak bisa diakses dari client): `paymentRefs` (klaim nomor referensi), `proofHashes` (klaim hash gambar), `rateLimits`.

## Request resto, voucher, ulasan

- **Request resto** (`/request`): request disimpan di `restaurantRequests/ig_<username>`, jadi satu username IG cuma bisa punya satu request. Request baru berstatus `review` dan baru tampil setelah dipublish admin di `/admin/requests`. Vote disimpan di `restaurantRequests/<id>/votes/<uid>`, dan `voteCount` diubah dalam transaksi yang sama. Maksimal 3 request per user per 24 jam.
- **Voucher** (`/admin/vouchers`): cuma motong fee jastip, harga produk gak kena. Dicek di `/api/vouchers/check` (maks 10 percobaan per 10 menit per user). Kalau lolos, order dan pemakaian voucher ditulis dalam satu transaksi di `/api/orders`, jadi kuota gak bisa kelebihan. Kuota balik kalau order dibatalkan (setujui pembatalan, atau status diubah ke `cancelled`). Snapshot voucher disimpan di `orders/<id>.voucher`.
- **Ulasan**: dari pesanan selesai (badge "Pesanan terverifikasi") atau dari link undangan `/u/<token>` (badge "Pelanggan setia"). Link dibuat di `/admin/reviews`. Yang disimpan di server cuma hash SHA-256 token-nya, jadi link cuma bisa disalin sesaat setelah dibuat. Detail link undangan ada di bagian berikut. Ulasan baru berstatus `pending`, dan admin cuma bisa publish, sembunyikan (wajib alasan), atau balas. Foto disimpan di R2 private `review-photos/`, lalu baru disalin ke bucket publik `reviews/` waktu dipublish. Rata-rata rating ada di `stats/reviews`.
- Query ulasan publik butuh index komposit `reviews (status, publishedAt desc)` di `firestore.indexes.json`. Deploy pakai `firebase deploy --only firestore:indexes`.

### Link undangan ulasan

- `SITE_URL` (server only, dibaca saat runtime, bukan di-inline saat build): domain production tanpa garis miring di akhir, contoh `https://shopandbite.vercel.app`. Link undangan dibentuk di server dari env ini. Kalau kosong, server pakai host request asal https dan sama dengan domain production Vercel (`VERCEL_PROJECT_PRODUCTION_URL`). Link ditolak dibuat kalau alamatnya localhost, IP, http, atau alamat preview Vercel, dan `/admin/reviews` menampilkan peringatan. Setelah mengubah `SITE_URL` di Vercel, redeploy.
- Token baru: 22 karakter base62 (`A–Z a–z 0–9`, lebih dari 128 bit), tanpa tanda baca, jadi gak terpotong di WhatsApp. Link: `https://<domain>/u/<token>`. Dokumen baru punya `format: "v2"`; dokumen tanpa field itu ditandai **Format lama** di admin.
- Halaman `/u/<token>` memvalidasi token di server (Admin SDK, tanpa cache) dan menampilkan state valid/belum login, sudah dipakai, kedaluwarsa, dicabut, atau gak ketemu tanpa perlu JavaScript. Spasi, karakter tak terlihat, dan tanda baca di ujung token dibuang sebelum hashing.
- Admin: tombol **Tes buka link**, **Cabut**, **Cabut semua yang belum dipakai**, **Buat ulang link** (cabut yang lama, buat token baru dengan label sama), dan **Buat ulang semua link format lama** (maksimal 100 per klik).
- `npx tsx scripts/inspect-invites.ts --dry-run`: read-only, menghitung undangan per status dan per format (lama/baru).
- `ALLOW_LOCAL_SITE_URL=1` cuma untuk E2E emulator (link `http://127.0.0.1`). Jangan diisi di Vercel.

## Notifikasi admin (Telegram)

Owner/admin dapat pesan Telegram otomatis untuk: order baru, bukti bayar masuk (plus hasil pra-cek Gemini kalau ada), pengajuan pembatalan, ulasan baru yang nunggu moderasi, dan request resto baru. Tiap jenis bisa dinyalakan/dimatikan di `/admin/settings` (disimpan di Firestore `settings/notifications`), dan ada tombol **Kirim notif tes** buat ngecek koneksi bot.

Env (server only, kecuali `NEXT_PUBLIC_SITE_URL`):

- `TELEGRAM_BOT_TOKEN`: token bot dari @BotFather.
- `TELEGRAM_CHAT_IDS`: satu atau lebih chat ID, pisah koma (contoh `123456789,-1001234567890`).
- `NEXT_PUBLIC_SITE_URL`: base URL website tanpa garis miring di akhir (contoh `https://shopandbite.vercel.app`), dipakai buat link ke halaman admin di pesan.

Kalau token atau chat ID kosong, notifikasi dilewati tanpa error. Kalau Telegram error atau gak merespons dalam 5 detik, proses utama tetap jalan (order tetap tersimpan), cuma ada log singkat tanpa data pribadi.

Cara bikin bot:

1. Buka Telegram, chat [@BotFather](https://t.me/BotFather), kirim `/newbot`.
2. Isi nama dan username bot (harus diakhiri `bot`).
3. BotFather kasih token seperti `123456789:AAE...`. Simpan di `TELEGRAM_BOT_TOKEN` (`.env.local` dan Environment Variables di Vercel). Jangan commit token ini.

Cara ambil chat ID:

1. Chat pribadi: buka bot kamu dan kirim pesan apa aja (misal `/start`). Grup: tambahkan bot ke grup lalu kirim satu pesan di grup.
2. Buka `https://api.telegram.org/bot<TOKEN>/getUpdates` di browser (ganti `<TOKEN>` dengan token bot).
3. Cari `"chat":{"id":...}`. Angka itu chat ID-nya. Chat ID grup biasanya negatif (contoh `-1001234567890`).
4. Masukkan ke `TELEGRAM_CHAT_IDS`, pisah koma kalau lebih dari satu, lalu klik **Kirim notif tes** di `/admin/settings`.

Biar gak dobel, tiap event yang udah dikirim ditandai di dokumen terkait: `orders/<id>.notifiedAt.order|proof|cancel`, `reviewMeta/<id>.notifiedAt.review`, dan `restaurantRequests/<id>.notifiedAt.request`. Upload bukti ulang atau pengajuan batal baru tetap dikirim lagi. Notif bukti dikirim setelah pra-cek jalan (otomatis habis customer upload), jadi hasil pra-cek ikut di pesan.

Di dashboard admin, menu Orders punya badge jumlah order yang perlu tindakan (bukti nunggu verifikasi + minta batal), judul tab jadi `(n) Admin · Shop and Bite`, dan muncul toast + bunyi singkat tiap ada order atau bukti baru selama dashboard terbuka. Bunyi bisa dimatikan dari sidebar (disimpan di localStorage).

## Migrasi v1.3

`scripts/migrate-v1-3.ts` menyesuaikan data Firestore dengan aturan v1.3: fee per resto (`feeRule`, `bundleFee`), Instagram resto, minuman (fee Rp5.000/cup dan masuk batch aktif), menu Rochi dan Salt, serta rekening di `settings/public`. Script ini idempotent dan gak menyentuh order.

```bash
npm run migrate:v1-3 -- --dry-run
npm run migrate:v1-3
```

## Rate limit

Endpoint yang butuh login dibatasi lewat koleksi `rateLimits` di Firestore (cuma bisa diakses server):

- Bikin pesanan: 5 kali per 10 menit per akun, dan maksimal 3 pesanan aktif yang belum dibayar per akun.
- Vote request resto: 30 kali per jam per akun.
- Link upload bukti bayar: maksimal 6 per pesanan (`orders/<id>.proofPresigns`). Admin bisa reset dari detail order.

Endpoint publik (`/api/track` per IP + Order ID, `/api/reviews/invite` per IP) gak pakai Firestore sama sekali. Kalau `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN` diisi, limit disimpan di Upstash Redis lewat `@upstash/ratelimit`. Kalau kosong, server pakai limiter di memori per instance dan nulis satu peringatan di log.

Cara siapin Upstash:

1. Buat database Redis di [console.upstash.com](https://console.upstash.com) (region terdekat dengan Vercel, misal Singapore).
2. Di tab **REST API**, salin `UPSTASH_REDIS_REST_URL` dan `UPSTASH_REDIS_REST_TOKEN`.
3. Isi keduanya di `.env.local` dan Environment Variables Vercel, lalu redeploy. Jangan commit token ini.

## Lifecycle bucket privat R2

Bukti bayar disimpan di bucket privat dengan prefix `proofs/`. Atur lifecycle secara manual di Cloudflare Dashboard → R2 → bucket privat → **Settings** → **Object lifecycle rules**:

1. Aturan `proofs-unconfirmed`: prefix `proofs/`, *Abort incomplete multipart uploads* setelah 2 hari.
2. Aturan `proofs-old`: prefix `proofs/`, *Delete objects* setelah 180 hari.

Catatan: lifecycle R2 cuma bisa memfilter prefix dan umur file, gak bisa tahu bukti mana yang udah dikonfirmasi di Firestore. File yang udah keupload tapi gak pernah dikonfirmasi tetap tersimpan sampai aturan 180 hari, tapi jumlahnya kecil karena tiap pesanan cuma dapat 6 link upload.

## Cara mencabut akses admin

Akses admin butuh tiga syarat sekaligus: klaim `admin` di Firebase Auth, email ada di `OWNER_EMAILS` (dibandingkan setelah trim dan huruf kecil), dan email udah terverifikasi. Semua route `/api/admin/*` ngecek token dengan `verifyIdToken(token, true)`, jadi token yang udah dicabut langsung ditolak. Dashboard juga nanya ulang ke server (`/api/admin/session`) sebelum memuat data.

Langkah mencabut:

1. Hapus email dari `OWNER_EMAILS` di `.env.local` dan Environment Variables Vercel, lalu redeploy.
2. Cek dulu akunnya:

   ```bash
   npm run revoke-admin -- --email orang@contoh.com --dry-run
   ```

3. Kalau hasilnya benar, jalankan tanpa `--dry-run`. Script menghapus klaim `admin` dan memanggil `revokeRefreshTokens`, jadi semua sesi akun itu langsung putus.

Kalau langkah 3 belum sempat dijalankan, akun yang udah dikeluarkan dari `OWNER_EMAILS` tetap ditolak semua route admin. Begitu akun itu login lagi lewat `/admin/login`, `/api/admin/claim` otomatis menghapus klaimnya dan mencabut refresh token-nya. Rules Firestore cuma bisa membaca klaim, jadi listener admin di browser yang masih terbuka baru berhenti setelah ID token yang lama kedaluwarsa (paling lama 1 jam).

## Migrasi proofCheck ke dokumen internal

Hasil pra-cek bukti bayar sekarang disimpan di `orders/{id}/internal/proofCheck` yang cuma bisa dibaca admin. Dokumen order cuma menyimpan `proofState`: `submitted`, `needs_reupload`, `verified`, atau `rejected`. `scripts/migrate-proofcheck-internal.ts` memindahkan `proofCheck` lama dan mengisi `proofState` untuk order yang udah ada.

```bash
npm run migrate:proofcheck -- --dry-run
npm run migrate:proofcheck
```

Deploy rules Firestore yang baru dulu, baru jalankan migrasi tanpa `--dry-run`. Route admin tetap bisa membaca `proofCheck` lama selama migrasi belum jalan.

## Testing

Semua test di bawah jalan di lokal dan gak nyentuh Firestore/R2 production. Rules test dan E2E pakai Firebase Emulator (project `demo-snb`), storage diganti folder lokal `.e2e-storage`, dan env dari `.env.local` dikosongkan buat server E2E.

Persiapan sekali:

- Java 11+ (buat Firebase Emulator), misalnya Eclipse Temurin.
- `npx playwright install chromium`

```bash
npm run lint
npm run typecheck
npm test              # unit test (node:test)
npm run test:rules    # rules Firestore di emulator
npm run test:e2e      # Playwright, mobile 390px + desktop, ke emulator
npm run build
```

`npm run test:e2e` menyalakan emulator Auth + Firestore, mengisi data dummy (`e2e/seed.ts`), build ke `.next-e2e`, lalu menjalankan Playwright di port 3100. Login pakai Auth Emulator, jadi gak ada akun Google asli yang dipakai. Owner E2E: `owner@e2e.test`.

Alur yang dicek: batch (menu → ketentuan → checkout → upload bukti → approve → mode belanja → print → selesai → ulasan), dadakan dan prioritas, jasa antri (Tji Laki 9 dengan pre-order dan resto custom) sampai Selesai, varian lebih mahal → kekurangan bayar, batal + refund, link undangan ulasan dipakai lalu dicabut, voucher, pratinjau admin untuk bukti bayar, bukti dari WA, bukti kekurangan bayar, foto struk, dan foto ulasan. `e2e/console.spec.ts` memastikan halaman utama customer dan admin gak punya error console, CSP, atau hydration.

Buat iterasi cepat pakai dev server:

```bash
firebase emulators:start --only auth,firestore --project demo-snb
npx tsx e2e/seed.ts          # dengan FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
npx tsx e2e/dev-server.ts
E2E_REUSE_SERVER=1 npx playwright test
```

## Migrasi status jasa antri

Order jasa antri yang statusnya sempat diubah pakai status jastip (mis. `shopping`) dibetulin sama `scripts/migrate-antri-status.ts`. Status antri sekarang cuma dibaca dari `queue.status` + status pembayaran, dan admin cuma dapat transisi antri yang valid.

```bash
npm run migrate:antri-status -- --dry-run
npm run migrate:antri-status
```

## Pratinjau file privat di admin

Bukti bayar, bukti dari WA, bukti kekurangan bayar, foto struk, dan foto ulasan yang belum dipublish dimuat lewat server (`?as=file`, same-origin) dulu. Kalau gagal, admin dapat pesan error dan tombol "Coba lagi" yang minta link baru. Link presigned R2 cuma dipakai sebagai cadangan atau buat "Buka ukuran penuh".

CORS bucket gak dibutuhkan buat `<img>`. Kalau nanti ada fitur yang `fetch()` langsung ke R2 dari browser, atur CORS bucket privat manual di dashboard Cloudflare (R2 → bucket → Settings → CORS policy), izinkan origin situs dengan method `GET`/`PUT`. Jangan diubah dari kode.
