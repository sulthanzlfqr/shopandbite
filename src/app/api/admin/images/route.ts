import { randomUUID } from "node:crypto";
import { adminDb } from "@/lib/firebase/admin";
import { createImageHandlers } from "@/lib/image-routes";
import { deleteObject, presignPut, publicBucket, publicUrlFor } from "@/lib/r2";
import { isAdmin, verifyAdminRequest } from "@/lib/server/auth";
import { withQuota } from "@/lib/server/quota";

const REFERENCES = [
  ["restaurants", "logo"],
  ["restaurants", "coverImage"],
  ["restaurants", "logoCrop.originalUrl"],
  ["restaurants", "coverCrop.originalUrl"],
  ["products", "image"],
  ["products", "imageCrop.originalUrl"],
] as const;

async function isReferenced(url: string) {
  const db = adminDb();
  const snaps = await Promise.all(REFERENCES.map(([col, field]) => db.collection(col).where(field, "==", url).limit(1).get()));
  return snaps.some((s) => !s.empty);
}

const handlers = createImageHandlers({
  verify: verifyAdminRequest,
  isAdmin: (token) => isAdmin(token as Parameters<typeof isAdmin>[0]),
  presign: (key, contentType, size) => presignPut(publicBucket(), key, contentType, size, 300),
  publicPrefix: () => publicUrlFor(""),
  newId: randomUUID,
  isReferenced,
  remove: (key) => deleteObject(publicBucket(), key),
});

function postHandler(request: Request) {
  return handlers.POST(request);
}

function deleteHandler(request: Request) {
  return handlers.DELETE(request);
}

export const POST = withQuota(postHandler);
export const DELETE = withQuota(deleteHandler);
