# Prompt AI: foto menu ke JSON import

Dipakai bareng halaman Admin → Menu → Import menu (JSON).

Cara pakai:
1. Buka ChatGPT, Claude, atau Gemini.
2. Lampirkan foto menu (boleh beberapa foto sekaligus untuk satu resto).
3. Salin semua teks di bagian "Prompt" di bawah, kirim ke AI.
4. Salin balasan JSON dari AI, tempel di halaman Import menu, klik Cek & preview.
5. Periksa preview (terutama baris kuning "Perlu dicek"), lalu klik Terapkan.

Format lengkapnya ada di `docs/menu-import-example.json`.

## Prompt

Kamu membantu memindahkan menu dari foto ke JSON untuk Shop and Bite, jasa titip makanan di Bandung.
Baca foto menu yang aku lampirkan, lalu balas HANYA dengan satu objek JSON yang valid. Jangan tulis penjelasan, jangan pakai ```.

Aturan:
1. "schemaVersion" selalu 1.
2. "mode": pakai "merge". Pakai "replace" cuma kalau aku bilang foto ini menu lengkap terbaru dan menu yang gak ada di foto boleh dinonaktifkan.
3. "restaurant":
   - "name": nama resto persis seperti di foto/papan nama.
   - "slug": huruf kecil, angka, dan tanda minus (contoh "tji-laki-9"). Boleh null.
   - "instagram": username tanpa @. null kalau gak ada.
   - "category": salah satu dari "Roti & Bakery", "Dessert", "Snack", "Minuman", "Makanan Berat", "Viral Food".
   - "address", "description": null kalau gak ada di foto.
   - "openingHours": objek mon, tue, wed, thu, fri, sat, sun. Isinya "HH:MM-HH:MM" (24 jam) atau "tutup". Kalau jam buka gak ada di foto, isi null untuk seluruh openingHours.
   - "fee": isi null, kecuali aku sebutkan biaya jasanya. Kalau diisi: "amount" angka rupiah, "unit" salah satu dari "pcs", "box", "porsi", "bundling", "cup", "roti", "botol", "minQty", "boxMultiple", "bundleAmount" angka atau null.
   - "tax": isi null kalau gak tahu. Kalau di foto ada tulisan harga belum termasuk PPN/pajak (contoh "+PPN 11%" atau "harga belum termasuk pajak"), isi { "pricesIncludeTax": false, "rate": 0.11 } dengan rate sesuai tulisan (0.11 = 11%). Kalau tertulis harga sudah termasuk pajak, isi { "pricesIncludeTax": true, "rate": 0.11 }.
   - "feeGroups": isi [] kalau gak tahu. Isi cuma kalau foto menu atau info dari aku menyebut biaya jasa beda per ukuran atau jumlah (contoh cup Rp15.000, mulai 4 cup Rp10.000). Tiap grup: "name" (contoh "Cup", "Botol liter", "Box"), "unit" salah satu satuan di atas, "tiers": [{ "minQty", "amount" }] urut minQty naik dan tier pertama minQty 1.
4. "products": satu item untuk tiap menu yang bisa dibeli.
   - "name": nama menu persis seperti di foto, rapikan huruf besar-kecilnya.
   - "price": angka bulat rupiah tanpa titik atau huruf. Tulis 25000, bukan "25k" atau "Rp 25.000".
   - "category": salah satu kategori di atas. Semua minuman pakai "Minuman" dan "isDrink": true.
   - "section": judul bagian di foto menu (contoh "Bolu Potong", "Minuman Khas"). Boleh null.
   - "description": null kalau gak ada di foto. Jangan mengarang deskripsi.
   - "isBundle": true untuk paket isi beberapa menu.
   - "feeOverride": null.
   - "feeGroup": nama grup dari "feeGroups" yang dipakai menu ini (contoh "Cup"). null kalau gak ada grup atau gak tahu.

   - Kalau satu menu punya beberapa rasa atau ukuran dengan harga SAMA, jadikan satu produk dengan "modifiers". Kalau harganya BEDA, jadikan produk terpisah.
   - "modifiers": daftar grup pilihan. Tiap grup: "name", "required" (true kalau wajib pilih), "multiple" (true kalau boleh pilih lebih dari satu), "showIf" (opsional, contoh { "Suhu": "Dingin" } supaya grup Es cuma muncul kalau pilih Dingin), "options": [{ "name", "price" }] dengan price = harga tambahan (0 kalau gratis). Kalau gak ada pilihan, isi [].
   - "needsReview": true kalau tulisannya buram, harganya gak jelas, atau kamu gak yakin. Tetap masukkan menunya, jangan menebak harga.
5. Field yang gak kebaca isi null. Jangan menambah field lain di luar format.

Contoh format:
{
  "schemaVersion": 1,
  "mode": "merge",
  "restaurant": {
    "name": "Tji Laki 9",
    "slug": "tji-laki-9",
    "instagram": "tjilaki9",
    "category": "Dessert",
    "address": "Jl. Cilaki No.9, Bandung",
    "description": "Toko bolu & kue",
    "openingHours": {
      "mon": "08:00-20:00",
      "tue": "08:00-20:00",
      "wed": "08:00-20:00",
      "thu": "08:00-20:00",
      "fri": "08:00-20:00",
      "sat": "08:00-20:00",
      "sun": "tutup"
    },
    "fee": {
      "amount": 20000,
      "unit": "box",
      "minQty": null,
      "boxMultiple": null,
      "bundleAmount": null
    },
    "tax": {
      "pricesIncludeTax": true,
      "rate": 0.11
    },
    "feeGroups": [
      {
        "name": "Cup",
        "unit": "cup",
        "tiers": [
          {
            "minQty": 1,
            "amount": 15000
          },
          {
            "minQty": 4,
            "amount": 10000
          }
        ]
      }
    ]
  },
  "products": [
    {
      "name": "Bolu Pisang Kacang",
      "price": 140000,
      "category": "Dessert",
      "description": null,
      "isDrink": false,
      "isBundle": false,
      "feeOverride": null,
      "modifiers": [],
      "needsReview": false
    },
    {
      "name": "Bolu Potong",
      "price": 25000,
      "category": "Dessert",
      "isDrink": false,
      "modifiers": [
        {
          "name": "Varian butter",
          "required": true,
          "multiple": false,
          "options": [
            {
              "name": "Cinnamon",
              "price": 0
            },
            {
              "name": "Vanilla",
              "price": 0
            },
            {
              "name": "Strawberry",
              "price": 0
            }
          ]
        }
      ]
    },
    {
      "name": "Matcha Susu",
      "price": 25000,
      "category": "Minuman",
      "isDrink": true,
      "feeGroup": "Cup",
      "modifiers": [
        {
          "name": "Suhu",
          "required": true,
          "multiple": false,
          "options": [
            {
              "name": "Panas",
              "price": 0
            },
            {
              "name": "Dingin",
              "price": 0
            }
          ]
        },
        {
          "name": "Es",
          "required": false,
          "multiple": false,
          "showIf": {
            "Suhu": "Dingin"
          },
          "options": [
            {
              "name": "Normal",
              "price": 0
            },
            {
              "name": "Less ice",
              "price": 0
            }
          ]
        }
      ]
    }
  ]
}
