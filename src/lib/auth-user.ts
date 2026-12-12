import type { User } from "firebase/auth";

export type AuthUser = {
  uid: string;
  displayName: string;
  email: string;
  photoURL: string;
};

export function toAuthUser(user: User): AuthUser {
  return {
    uid: user.uid,
    displayName: user.displayName?.trim() || user.email?.split("@")[0] || "Pelanggan",
    email: (user.email ?? "").toLowerCase(),
    photoURL: user.photoURL ?? "",
  };
}
