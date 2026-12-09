import example from "../../../docs/menu-import-example.json";
import { IMPORT_CATEGORIES } from "./schema";
import { FEE_UNITS } from "../fees";

export const MENU_IMPORT_EXAMPLE = example;

export const MENU_IMPORT_EXAMPLE_TEXT = JSON.stringify(example, null, 2);

const RULES = `Kamu membantu memindahkan menu dari foto ke JSON untuk Shop and Bite, jasa titip makanan di Bandung.
Baca foto menu yang aku lampirkan, lalu balas HANYA dengan satu objek JSON yang valid. Jangan tulis penjelasan, jangan pakai \`\`\`.

Aturan:
1. "schemaVersion" selalu 1.
2. "mode": pakai "merge". Pakai "replace" cuma kalau aku bilang foto ini menu lengkap terbaru dan menu yang gak ada di foto boleh dinonaktifkan.
3. "restaurant":
   - "name": nama resto persis seperti di foto/papan nama.
   - "slug": huruf kecil, angka, dan tanda minus (contoh "tji-laki-9"). Boleh null.
   - "instagram": username tanpa @. null kalau gak ada.
   - "category": salah satu dari ${IMPORT_CATEGORIES.map((c) => `"${c}"`).join(", ")}.
   - "address", "description": null kalau gak ada di foto.
   - "openingHours": objek mon, tue, wed, thu, fri, sat, sun. Isinya "HH:MM-HH:MM" (24 jam) atau "tutup". Kalau jam buka gak ada di foto, isi null untuk seluruh openingHours.
   - "fee": isi null, kecuali aku sebutkan biaya jasanya. Kalau diisi: "amount" angka rupiah, "unit" salah satu dari ${FEE_UNITS.map((u) => `"${u}"`).join(", ")}, "minQty", "boxMultiple", "bundleAmount" angka atau null.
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
${MENU_IMPORT_EXAMPLE_TEXT}`;

export const MENU_IMPORT_PROMPT = RULES;
