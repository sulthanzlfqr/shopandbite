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

Customer: `/`, `/restaurants`, `/restaurants/[slug]`, `/cart`, `/checkout`, `/payment?order=ID`, `/login`, `/account`, `/account/orders`, `/account/orders/[id]`, `/track`

Owner: `/admin/login` (password bebas, min. 4 karakter), `/admin/dashboard`, `/admin/orders`, `/admin/restaurants`, `/admin/menu`, `/admin/batches`, `/admin/shopping-list`, `/admin/finance`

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
- QRIS dan bukti bayar hanya placeholder. Verifikasi pembayaran manual via WhatsApp.
- Kontak (WA admin, Instagram) dan detail rekening/e-wallet placeholder ada di `src/lib/config.ts`.
- Login Google masih mock di `src/lib/auth.ts` (interface `AuthProvider`), tinggal diganti implementasi Firebase Auth.
- Menu resto masih contoh (`isDemo: true`) dan ditandai di UI. Ganti lewat `/admin/menu`.
