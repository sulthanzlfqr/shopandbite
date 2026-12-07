import { GoogleAuthProvider, signInWithPopup, signOut as firebaseSignOut, type User } from "firebase/auth";
import { firebaseAuth } from "@/lib/firebase/client";

export type AuthUser = {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
};

export interface AuthProvider {
  signInWithGoogle(): Promise<AuthUser>;
  signOut(): Promise<void>;
}

export function toAuthUser(user: User): AuthUser {
  return {
    uid: user.uid,
    displayName: user.displayName?.trim() || user.email?.split("@")[0] || "Pelanggan",
    email: (user.email ?? "").toLowerCase(),
    photoURL: user.photoURL ?? "",
  };
}

export const firebaseGoogleAuth: AuthProvider = {
  async signInWithGoogle() {
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
    const result = await signInWithPopup(firebaseAuth(), provider);
    return toAuthUser(result.user);
  },
  async signOut() {
    await firebaseSignOut(firebaseAuth());
  },
};

export const authProvider: AuthProvider = firebaseGoogleAuth;

export function authErrorMessage(err: unknown): string | null {
  const code = typeof err === "object" && err && "code" in err ? String((err as { code: unknown }).code) : "";
  if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request" || code === "auth/user-cancelled") return null;
  if (code === "auth/popup-blocked") return "Popup Google diblokir browser. Izinkan popup buat situs ini, terus coba lagi.";
  if (code === "auth/network-request-failed") return "Koneksi internet bermasalah. Cek koneksimu, terus coba lagi.";
  if (code === "auth/operation-not-supported-in-this-environment" || code === "auth/web-storage-unsupported") return "Browser ini gak bisa login Google. Buka link ini di Chrome atau Safari, terus coba lagi.";
  if (code === "auth/unauthorized-domain") return "Domain ini belum diizinkan buat login Google. Hubungi admin ya.";
  return "Gagal masuk pakai Google. Coba lagi ya.";
}
