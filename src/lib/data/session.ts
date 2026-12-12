"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toAuthUser, type AuthUser } from "@/lib/auth-user";
import { firestoreErrorMessage, tsToLocal } from "@/lib/data/convert";
import type { Address, Customer } from "@/lib/types";
import type { Profile } from "./session-store";

type SessionState = { user: AuthUser | null; admin: boolean; authReady: boolean };
type Keyed<T> = { uid: string; data: T };

const loadAuth = () => import("./session-auth");
const loadStore = () => import("./session-store");

const ID_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

function newDocId() {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => ID_CHARS[b % ID_CHARS.length]).join("");
}

export function useSession(notify: (message: string) => void) {
  const [session, setSession] = useState<SessionState>({ user: null, admin: false, authReady: false });
  const [profile, setProfile] = useState<Keyed<Profile | null> | null>(null);
  const [addresses, setAddresses] = useState<Keyed<Address[]> | null>(null);
  const addressesRef = useRef<Address[]>([]);
  const uid = session.user?.uid ?? null;

  useEffect(() => {
    let off: (() => void) | undefined;
    let cancelled = false;
    loadAuth().then(({ watchIdToken }) => {
      if (cancelled) return;
      off = watchIdToken(async (u) => {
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
    }).catch(() => {
      if (!cancelled) setSession({ user: null, admin: false, authReady: true });
    });
    return () => {
      cancelled = true;
      off?.();
    };
  }, []);

  useEffect(() => {
    if (!uid) return;
    let off: (() => void) | undefined;
    let cancelled = false;
    Promise.all([loadAuth(), loadStore()])
      .then(([{ currentUser }, store]) => {
        if (cancelled) return;
        const current = currentUser();
        if (current && current.uid === uid) store.ensureCustomer(current).catch(() => {});
        off = store.watchCustomer(uid, {
          profile: (data) => setProfile({ uid, data }),
          addresses: (data) => setAddresses({ uid, data }),
          profileError: (err) => {
            setProfile({ uid, data: null });
            notify(firestoreErrorMessage(err, "Gagal memuat profil"));
          },
          addressesError: (err) => {
            setAddresses({ uid, data: [] });
            notify(firestoreErrorMessage(err, "Gagal memuat alamat"));
          },
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setProfile({ uid, data: null });
        setAddresses({ uid, data: [] });
        notify(firestoreErrorMessage(err, "Gagal memuat profil"));
      });
    return () => {
      cancelled = true;
      off?.();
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
      loadStore()
        .then((store) => store.writeProfile(uid, patch))
        .catch(fail("Gagal menyimpan profil"));
    },
    [uid, fail],
  );

  const saveAddress = useCallback(
    (address: Address): Address => {
      if (!uid) return address;
      const final: Address = { ...address, id: address.id || newDocId() };
      const current = addressesRef.current;
      const exists = current.some((a) => a.id === final.id);
      let list = exists ? current.map((a) => (a.id === final.id ? final : a)) : [...current, final];
      if (list.length === 1) list = list.map((a) => ({ ...a, isDefault: true }));
      else if (final.isDefault) list = list.map((a) => ({ ...a, isDefault: a.id === final.id }));
      if (!list.some((a) => a.isDefault)) list = list.map((a, i) => ({ ...a, isDefault: i === 0 }));
      loadStore()
        .then((store) => store.writeAddresses(uid, final, exists, list, current))
        .catch(fail("Gagal menyimpan alamat"));
      return list.find((a) => a.id === final.id) ?? final;
    },
    [uid, fail],
  );

  const deleteAddress = useCallback(
    (id: string) => {
      if (!uid) return;
      const current = addressesRef.current;
      loadStore()
        .then((store) => store.removeAddress(uid, id, current))
        .catch(fail("Gagal menghapus alamat"));
    },
    [uid, fail],
  );

  const setDefaultAddress = useCallback(
    (id: string) => {
      if (!uid) return;
      const current = addressesRef.current;
      loadStore()
        .then((store) => store.writeDefaultAddress(uid, id, current))
        .catch(fail("Gagal mengubah alamat utama"));
    },
    [uid, fail],
  );

  const refreshClaims = useCallback(async () => {
    const u = (await loadAuth()).currentUser();
    if (!u) return false;
    const admin = (await u.getIdTokenResult(true)).claims.admin === true;
    setSession({ user: toAuthUser(u), admin, authReady: true });
    return admin;
  }, []);

  const signOut = useCallback(async () => {
    const { authProvider } = await import("@/lib/auth");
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
