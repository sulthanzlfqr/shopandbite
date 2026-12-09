import { initializeApp } from "firebase-admin/app";
import { FieldValue, getFirestore, type WriteBatch } from "firebase-admin/firestore";
import { PRODUCTS, RESTAURANTS } from "../src/lib/mock-data";
import { CONTACT, DEFAULT_BANK_ACCOUNTS } from "../src/lib/config";
import { DEFAULT_ANTRI_PRICES } from "../src/lib/antri";
import { planTjiLakiAntri } from "../src/lib/migrations/tji-laki-antri";
import { E2E } from "./env";

const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
if (!firestoreHost || !authHost) throw new Error("Seed E2E cuma boleh jalan ke emulator (FIRESTORE_EMULATOR_HOST dan FIREBASE_AUTH_EMULATOR_HOST wajib).");
if (!/^(127\.0\.0\.1|localhost):\d+$/.test(firestoreHost) || !/^(127\.0\.0\.1|localhost):\d+$/.test(authHost)) throw new Error("Host emulator harus lokal.");

const projectId = E2E.projectId;
const db = getFirestore(initializeApp({ projectId }));
db.settings({ ignoreUndefinedProperties: true });

function localIso(ms: number) {
  return new Date(ms + 7 * 3600_000).toISOString().slice(0, 16);
}

async function clearEmulators() {
  await fetch(`http://${firestoreHost}/emulator/v1/projects/${projectId}/databases/(default)/documents`, { method: "DELETE" });
  await fetch(`http://${authHost}/emulator/v1/projects/${projectId}/accounts`, { method: "DELETE" });
}

type Write = { collection: string; id: string; data: Record<string, unknown> };

async function commitAll(writes: Write[]) {
  let batch: WriteBatch = db.batch();
  let count = 0;
  for (const w of writes) {
    batch.set(db.collection(w.collection).doc(w.id), w.data);
    if (++count === 400) {
      await batch.commit();
      batch = db.batch();
      count = 0;
    }
  }
  if (count > 0) await batch.commit();
}

async function main() {
  await clearEmulators();
  const now = Date.now();
  const deadline = localIso(now + 3 * 86400_000);
  const shoppingDate = localIso(now + 4 * 86400_000).slice(0, 10);
  const restaurantIds = RESTAURANTS.map((r) => r.id);
  const plan = planTjiLakiAntri(RESTAURANTS, PRODUCTS, []);
  const writes: Write[] = [
    ...RESTAURANTS.map((r, position) => ({ collection: "restaurants", id: r.id, data: r.id === E2E.taxResto.id ? { ...r, position, tax: { pricesIncludeTax: false, rate: 0.11 }, feeGroups: [E2E.cupGroup] } : { ...r, position } })),
    ...PRODUCTS.map((p, position) => ({ collection: "products", id: p.id, data: p.restaurantId === E2E.taxResto.id && p.name === E2E.taxResto.drink ? { ...p, position, feeGroupId: E2E.cupGroup.id } : { ...p, position } })),
    { collection: "batches", id: E2E.batchId, data: { number: 99, name: "Batch E2E", shoppingDate, deadline, status: "open", capacity: 500, restaurantIds, orderCount: 0, position: 0 } },
    {
      collection: "settings",
      id: "public",
      data: {
        contact: { ...CONTACT },
        bankAccounts: DEFAULT_BANK_ACCOUNTS,
        acceptDadakan: true,
        acceptPrioritas: true,
        acceptAntri: true,
        antriPrices: DEFAULT_ANTRI_PRICES,
        holidays: [],
        updatedAt: FieldValue.serverTimestamp(),
      },
    },
    { collection: "settings", id: "notifications", data: { events: {} } },
    {
      collection: "vouchers",
      id: E2E.voucher,
      data: {
        type: "amount",
        value: 2000,
        maxDiscount: null,
        minSubtotal: 0,
        startsAt: localIso(now - 86400_000),
        endsAt: localIso(now + 30 * 86400_000),
        quota: 100,
        perUserLimit: 5,
        firstOrderOnly: false,
        restaurantIds: [],
        batchIds: [],
        active: true,
        usedCount: 0,
        totalDiscount: 0,
        createdAt: FieldValue.serverTimestamp(),
      },
    },
  ];
  if (plan.place?.action === "create") writes.push({ collection: "queuePlaces", id: E2E.tjiLakiPlaceId, data: { ...plan.place.data, address: "Jl. Tirtayasa No. 9", instagram: "tjilaki9", openingHours: null } });
  for (const u of plan.productUpdates) writes.push({ collection: "products", id: u.id, data: { ...PRODUCTS.find((p) => p.id === u.id), modifiers: u.modifiers } });
  await commitAll(writes);
  console.log(`Seed E2E: ${RESTAURANTS.length} resto, ${PRODUCTS.length} produk, batch ${E2E.batchId} (deadline ${deadline}), tempat antri ${plan.place ? "Tji Laki 9" : "-"}, voucher ${E2E.voucher}.`);
}

main().then(
  () => process.exit(0),
  (err) => {
    console.error(err);
    process.exit(1);
  },
);
