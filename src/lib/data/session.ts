"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { onIdTokenChanged, type User } from "firebase/auth";
import { collection, deleteField, doc, getDoc, onSnapshot, serverTimestamp, setDoc, writeBatch } from "firebase/firestore";
import { authProvider, toAuthUser, type AuthUser } from "@/lib/auth";
import { firebaseAuth, firestore } from "@/lib/firebase/client";
import { firestoreErrorMessage, tsMillis, tsToLocal } from "@/lib/data/convert";
import { loginSignature, parseLoginStamp, shouldTouchLogin } from "@/lib/login-touch";
import type { Address, Customer } from "@/lib/types";

type SessionState = { user: AuthUser | null; admin: boolean; authReady: boolean };
type Profile = { name?: string; phone?: string; createdAt?: unknown };
type Keyed<T> = { uid: string; data: T };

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

async function ensureCustomer(u: User) {
  const user = toAuthUser(u);
  const key = `snb:login:${u.uid}`;
  const sig = loginSignature(user.email, user.photoURL);
  const now = Date.now();
  if (!shouldTouchLogin(readStamp(key), sig, now)) return;
  const db = firestore();
  const ref = doc(db, "customers", u.uid);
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

export function useSession(notify: (message: string) => void) {
  const [session, setSession] = useState<SessionState>({ user: null, admin: false, authReady: false });
  const [profile, setProfile] = useState<Keyed<Profile | null> | null>(null);
  const [addresses, setAddresses] = useState<Keyed<Address[]> | null>(null);
  const addressesRef = useRef<Address[]>([]);
  const uid = session.user?.uid ?? null;

  useEffect(() => {
    return onIdTokenChanged(firebaseAuth(), async (u) => {
      if (!u) {
        setSession({ user: null, admin: false, authReady: true });
        return;
      }
      const user = toAuthUser(u);
      setSession((s) => (s.user?.uid === user.uid ? { ...s, user } : { user, admin: false, authReady: false }));
      let admin = false;
      try {
        admin = (await u.getIdTokenResult()).claims.admin === true;
      } catch {}
      setSession({ user, admin, authReady: true });
    });
  }, []);

  useEffect(() => {
    if (!uid) return;
    const current = firebaseAuth().currentUser;
    if (current && current.uid === uid) ensureCustomer(current).catch(() => {});
    const db = firestore();
    const offProfile = onSnapshot(
      doc(db, "customers", uid),
      (snap) => setProfile({ uid, data: snap.exists() ? (snap.data() as Profile) : null }),
      (err) => {
        setProfile({ uid, data: null });
        notify(firestoreErrorMessage(err, "Gagal memuat profil"));
      },
    );
    const offAddresses = onSnapshot(
      collection(db, "customers", uid, "addresses"),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, createdAt: d.data({ serverTimestamps: "estimate" }).createdAt, data: d.data() }))
          .sort((a, b) => tsMillis(a.createdAt) - tsMillis(b.createdAt))
          .map(({ id, data }) => ({ ...(data as Omit<Address, "id">), id }) as Address);
        setAddresses({ uid, data: list });
      },
      (err) => {
        setAddresses({ uid, data: [] });
        notify(firestoreErrorMessage(err, "Gagal memuat alamat"));
      },
    );
    return () => {
      offProfile();
      offAddresses();
    };
  }, [uid, notify]);

  const addressList = useMemo(() => (addresses && addresses.uid === uid ? addresses.data : []), [addresses, uid]);
  useEffect(() => {
    addressesRef.current = addressList;
  }, [addressList]);

  const profileData = profile && profile.uid === uid ? profile.data : null;
  const customerReady = !uid || (profile?.uid === uid && addresses?.uid === uid);

  const customer: Customer | null = useMemo(() => {
    if (!session.user) return null;
    return {
      id: session.user.uid,
      name: profileData?.name || session.user.displayName,
      email: session.user.email,
      photoURL: session.user.photoURL,
      phone: profileData?.phone || undefined,
      addresses: addressList,
      createdAt: profileData?.createdAt ? tsToLocal(profileData.createdAt).slice(0, 10) : "",
    };
  }, [session.user, profileData, addressList]);

  const fail = useCallback((fallback: string) => (err: unknown) => notify(firestoreErrorMessage(err, fallback)), [notify]);

  const updateProfile = useCallback(
    (patch: Partial<Pick<Customer, "name" | "phone">>) => {
      if (!uid) return;
      const data: Record<string, unknown> = { updatedAt: serverTimestamp() };
      for (const k of PROFILE_KEYS) if (k in patch) data[k] = patch[k] ? patch[k] : deleteField();
      setDoc(doc(firestore(), "customers", uid), data, { merge: true }).catch(fail("Gagal menyimpan profil"));
    },
    [uid, fail],
  );

  const saveAddress = useCallback(
    (address: Address): Address => {
      if (!uid) return address;
      const db = firestore();
      const col = collection(db, "customers", uid, "addresses");
      const ref = address.id ? doc(col, address.id) : doc(col);
      const final: Address = { ...address, id: ref.id };
      const current = addressesRef.current;
      const exists = current.some((a) => a.id === final.id);
      let list = exists ? current.map((a) => (a.id === final.id ? final : a)) : [...current, final];
      if (list.length === 1) list = list.map((a) => ({ ...a, isDefault: true }));
      else if (final.isDefault) list = list.map((a) => ({ ...a, isDefault: a.id === final.id }));
      if (!list.some((a) => a.isDefault)) list = list.map((a, i) => ({ ...a, isDefault: i === 0 }));
      const batch = writeBatch(db);
      for (const a of list) {
        if (a.id === final.id) {
          batch.set(ref, { ...addressData(a), ...(exists ? {} : { createdAt: serverTimestamp() }), updatedAt: serverTimestamp() }, { merge: true });
        } else {
          const before = current.find((x) => x.id === a.id);
          if (before && before.isDefault !== a.isDefault) batch.update(doc(col, a.id), { isDefault: a.isDefault, updatedAt: serverTimestamp() });
        }
      }
      batch.commit().catch(fail("Gagal menyimpan alamat"));
      return list.find((a) => a.id === final.id) ?? final;
    },
    [uid, fail],
  );

  const deleteAddress = useCallback(
    (id: string) => {
      if (!uid) return;
      const db = firestore();
      const col = collection(db, "customers", uid, "addresses");
      const current = addressesRef.current;
      const removed = current.find((a) => a.id === id);
      const rest = current.filter((a) => a.id !== id);
      const batch = writeBatch(db);
      batch.delete(doc(col, id));
      if (removed?.isDefault && rest.length && !rest.some((a) => a.isDefault)) batch.update(doc(col, rest[0].id), { isDefault: true, updatedAt: serverTimestamp() });
      batch.commit().catch(fail("Gagal menghapus alamat"));
    },
    [uid, fail],
  );

  const setDefaultAddress = useCallback(
    (id: string) => {
      if (!uid) return;
      const db = firestore();
      const col = collection(db, "customers", uid, "addresses");
      const batch = writeBatch(db);
      for (const a of addressesRef.current) {
        const next = a.id === id;
        if (a.isDefault !== next) batch.update(doc(col, a.id), { isDefault: next, updatedAt: serverTimestamp() });
      }
      batch.commit().catch(fail("Gagal mengubah alamat utama"));
    },
    [uid, fail],
  );

  const refreshClaims = useCallback(async () => {
    const u = firebaseAuth().currentUser;
    if (!u) return false;
    const admin = (await u.getIdTokenResult(true)).claims.admin === true;
    setSession({ user: toAuthUser(u), admin, authReady: true });
    return admin;
  }, []);

  const signOut = useCallback(async () => {
    await authProvider.signOut();
  }, []);

  return {
    user: session.user,
    admin: session.admin,
    authReady: session.authReady,
    customer,
    customerReady,
    updateProfile,
    saveAddress,
    deleteAddress,
    setDefaultAddress,
    refreshClaims,
    signOut,
  };
}
