import { collection, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { firestore } from "@/lib/firebase/client";
import { orderFromDoc, type OrderDoc } from "@/lib/data/order-doc";
import type { Order } from "@/lib/types";

export function watchCustomerOrders(uid: string, next: (orders: Order[]) => void, fail: (err: unknown) => void) {
  const q = query(collection(firestore(), "orders"), where("customerId", "==", uid), orderBy("createdAt", "desc"));
  return onSnapshot(q, (snap) => next(snap.docs.map((d) => orderFromDoc(d.id, d.data({ serverTimestamps: "estimate" }) as OrderDoc))), fail);
}
