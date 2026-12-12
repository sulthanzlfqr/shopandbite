import type { User } from "firebase/auth";
import { collection, deleteField, doc, getDoc, onSnapshot, serverTimestamp, setDoc, writeBatch } from "firebase/firestore";
import { toAuthUser } from "@/lib/auth-user";
import { firestore } from "@/lib/firebase/client";
import { tsMillis } from "@/lib/data/convert";
import { loginSignature, parseLoginStamp, shouldTouchLogin } from "@/lib/login-touch";
import type { Address, Customer } from "@/lib/types";

export type Profile = { name?: string; phone?: string; createdAt?: unknown };

const PROFILE_KEYS = ["name", "phone"] as const;

function readStamp(key: string) {
  try {
    return parseLoginStamp(window.localStorage.getItem(key));
  } catch {
    return null;
  }
}

function writeStamp(key: string, value: { at: number; sig: string }) {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export async function ensureCustomer(u: User) {
  const user = toAuthUser(u);
  const key = `snb:login:${u.uid}`;
  const sig = loginSignature(user.email, user.photoURL);
  const now = Date.now();
  if (!shouldTouchLogin(readStamp(key), sig, now)) return;
  const ref = doc(firestore(), "customers", u.uid);
  const snap = await getDoc(ref);
  if (snap.exists()) {
    await setDoc(ref, { email: user.email, photoURL: user.photoURL, lastLoginAt: serverTimestamp() }, { merge: true });
  } else {
    await setDoc(ref, {
      name: user.displayName,
      email: user.email,
      photoURL: user.photoURL,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastLoginAt: serverTimestamp(),
    });
  }
  writeStamp(key, { at: now, sig });
}

function addressData(a: Address) {
  return {
    label: a.label,
    recipientName: a.recipientName,
    phone: a.phone,
    address: a.address,
    province: a.province,
    city: a.city,
    district: a.district,
    postalCode: a.postalCode,
    instructions: a.instructions ?? "",
    isDefault: a.isDefault,
  };
}

export function watchCustomer(
  uid: string,
  handlers: { profile: (data: Profile | null) => void; addresses: (list: Address[]) => void; profileError: (err: unknown) => void; addressesError: (err: unknown) => void },
) {
  const db = firestore();
  const offProfile = onSnapshot(
    doc(db, "customers", uid),
    (snap) => handlers.profile(snap.exists() ? (snap.data() as Profile) : null),
    handlers.profileError,
  );
  const offAddresses = onSnapshot(
    collection(db, "customers", uid, "addresses"),
    (snap) =>
      handlers.addresses(
        snap.docs
          .map((d) => ({ id: d.id, createdAt: d.data({ serverTimestamps: "estimate" }).createdAt, data: d.data() }))
          .sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt))
          .map(({ id, data }) => ({ ...(data as Omit<Address, "id">), id }) as Address),
      ),
    handlers.addressesError,
  );
  return () => {
    offProfile();
    offAddresses();
  };
}

export function writeProfile(uid: string, patch: Partial<Pick<Customer, "name" | "phone">>) {
  const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
  for (const k of PROFILE_KEYS) if (k in patch) data[k] = patch[k] ? patch[k] : deleteField();
  return setDoc(doc(firestore(), "customers", uid), data, { merge: true });
}

export function writeAddresses(uid: string, final: Address, exists: boolean, list: Address[], current: Address[]) {
  const db = firestore();
  const col = collection(db, "customers", uid, "addresses");
  const batch = writeBatch(db);
  for (const a of list) {
    if (a.id === final.id) {
      batch.set(doc(col, a.id), { ...addressData(a), ...(exists ? {} : { createdAt: serverTimestamp() }), updatedAt: serverTimestamp() }, { merge: true });
    } else {
      const before = current.find((x) => x.id === a.id);
      if (before && before.isDefault !== a.isDefault) batch.update(doc(col, a.id), { isDefault: a.isDefault, updatedAt: serverTimestamp() });
    }
  }
  return batch.commit();
}

export function removeAddress(uid: string, id: string, current: Address[]) {
  const db = firestore();
  const col = collection(db, "customers", uid, "addresses");
  const removed = current.find((a) => a.id === id);
  const rest = current.filter((a) => a.id !== id);
  const batch = writeBatch(db);
  batch.delete(doc(col, id));
  if (removed?.isDefault && rest.length && !rest.some((a) => a.isDefault)) batch.update(doc(col, rest[0].id), { isDefault: true, updatedAt: serverTimestamp() });
  return batch.commit();
}

export function writeDefaultAddress(uid: string, id: string, current: Address[]) {
  const db = firestore();
  const col = collection(db, "customers", uid, "addresses");
  const batch = writeBatch(db);
  for (const a of current) {
    const next = a.id === id;
    if (a.isDefault !== next) batch.update(doc(col, a.id), { isDefault: next, updatedAt: serverTimestamp() });
  }
  return batch.commit();
}
