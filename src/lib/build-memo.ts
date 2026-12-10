import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

export const BUILD_PHASE = "phase-production-build";
const WAIT_MS = 60_000;
const POLL_MS = 100;
const FRESH_MS = 30 * 60 * 1000;

export function isBuildPhase() {
  return process.env.NEXT_PHASE === BUILD_PHASE;
}

type Stored<T> = { ok: true; value: T } | { ok: false; error: string };

function memoDir() {
  return path.join(process.cwd(), process.env.NEXT_DIST_DIR || ".next", "cache", "snb-build");
}

function readStored<T>(file: string): Stored<T> | null {
  try {
    if (!existsSync(file) || Date.now() - statSync(file).mtimeMs > FRESH_MS) return null;
    return JSON.parse(readFileSync(file, "utf8")) as Stored<T>;
  } catch {
    return null;
  }
}

function writeStored<T>(file: string, value: Stored<T>) {
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(value));
  renameSync(tmp, file);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function buildMemo<T>(key: string, load: () => Promise<T>): Promise<T> {
  if (!isBuildPhase()) return load();
  const dir = memoDir();
  try {
    mkdirSync(dir, { recursive: true });
  } catch {
    return load();
  }
  const file = path.join(dir, `${key}-${process.ppid}.json`);
  const unwrap = (s: Stored<T>) => {
    if (s.ok) return s.value;
    throw new Error(s.error);
  };
  const ready = readStored<T>(file);
  if (ready) return unwrap(ready);
  let owner = false;
  try {
    closeSync(openSync(`${file}.lock`, "wx"));
    owner = true;
  } catch {}
  if (owner) {
    try {
      const value = await load();
      writeStored(file, { ok: true, value });
      return value;
    } catch (err) {
      writeStored(file, { ok: false, error: err instanceof Error ? err.message : String(err) });
      throw err;
    }
  }
  const until = Date.now() + WAIT_MS;
  while (Date.now() < until) {
    await sleep(POLL_MS);
    const s = readStored<T>(file);
    if (s) return unwrap(s);
  }
  return load();
}
