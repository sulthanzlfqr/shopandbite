import { isDocId, parseBatchInput, type BatchInput } from "./batch-input";

type Token = { [claim: string]: unknown } | null;

export type BatchRouteDeps = {
  verify: (request: Request) => Promise<Token>;
  isAdmin: (token: NonNullable<Token>) => boolean;
  newId: () => string;
  save: (id: string, data: BatchInput["data"], isNew: boolean) => Promise<void>;
  remove: (id: string) => Promise<void>;
  expireCatalog: (id: string) => unknown;
};

function json(status: number, body: unknown) {
  return Response.json(body, { status });
}

async function readBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function createBatchHandlers(deps: BatchRouteDeps) {
  async function authorize(request: Request) {
    const token = await deps.verify(request);
    if (!token) return json(401, { error: "Kamu perlu masuk dulu." });
    if (!deps.isAdmin(token)) return json(403, { error: "Khusus owner." });
    return null;
  }

  async function POST(request: Request) {
    const denied = await authorize(request);
    if (denied) return denied;
    const parsed = parseBatchInput(await readBody(request));
    if ("error" in parsed) return json(400, { error: parsed.error });
    const id = parsed.id ?? deps.newId();
    try {
      await deps.save(id, parsed.data, parsed.id === null);
    } catch {
      return json(500, { error: "Gagal menyimpan batch. Coba lagi ya." });
    }
    await deps.expireCatalog(id);
    return json(200, { ok: true, id });
  }

  async function DELETE(request: Request) {
    const denied = await authorize(request);
    if (denied) return denied;
    const body = await readBody(request);
    const id = body && typeof body === "object" ? (body as { id?: unknown }).id : undefined;
    if (!isDocId(id)) return json(400, { error: "ID batch gak valid." });
    try {
      await deps.remove(id);
    } catch {
      return json(500, { error: "Gagal menghapus batch. Coba lagi ya." });
    }
    await deps.expireCatalog(id);
    return json(200, { ok: true });
  }

  return { POST, DELETE };
}
