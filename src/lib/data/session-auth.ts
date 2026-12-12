import { onIdTokenChanged, type User } from "firebase/auth";
import { firebaseAuth } from "@/lib/firebase/app";

export function watchIdToken(callback: (user: User | null) => void) {
  return onIdTokenChanged(firebaseAuth(), callback);
}

export function currentUser() {
  return firebaseAuth().currentUser;
}
