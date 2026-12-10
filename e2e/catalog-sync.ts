import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { E2E } from "./env";

export async function resyncCatalog() {
  process.env.FIREBASE_AUTH_EMULATOR_HOST ??= E2E.authHost;
  const app = getApps().find((a) => a.name === "e2e-catalog-sync") ?? initializeApp({ projectId: E2E.projectId }, "e2e-catalog-sync");
  const auth = getAuth(app);
  const owner = await auth.getUserByEmail(E2E.ownerEmail);
  const custom = await auth.createCustomToken(owner.uid);
  const signIn = await fetch(`http://${E2E.authHost}/identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=e2e`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: custom, returnSecureToken: true }),
  });
  const { idToken } = (await signIn.json()) as { idToken?: string };
  if (!idToken) throw new Error("Gagal ambil token owner buat sinkron katalog");
  const res = await fetch(`${E2E.baseURL}/api/admin/revalidate`, {
    method: "POST",
    headers: { authorization: `Bearer ${idToken}`, "content-type": "application/json" },
    body: JSON.stringify({ tags: ["catalog"] }),
  });
  if (!res.ok) throw new Error(`Sinkron katalog gagal: HTTP ${res.status}`);
}
