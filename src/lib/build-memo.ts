import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { DeadlineError, isDeadlineError, withDeadline } from "@/lib/deadline";

export const BUILD_PHASE = "phase-production-build";
export const LOAD_MS = 8_000;
export const WAIT_MS = 10_000;
export const LOCK_STALE_MS = 15_000;
const POLL_MS = 100;
const FRESH_MS = 30 * 60 * 1000;

export function isBuildPhase() {
  return process.env.NEXT_PHASE === BUILD_PHASE;
}

type Stored<T> = { ok: true; value: T } | { ok: false; error: string; deadline?: { label: string; ms: number } };

export type MemoOptions = { dir?: string; loadMs?: number; waitMs?: number; lockStaleMs?: number; now?: () => number };

function memoDir() {
  return path.join(process.cwd(), process.env.NEXT_DIST_DIR || ".next", "cache", "snb-build");
}

function readStored<T>(file: string, now: number): Stored<T> | null {
  try {
    if (!existsSync(file) || now - statSync(file).mtimeMs > FRESH_MS) return null;
    return JSON.parse(readFileSync(file, "utf8")) as Stored<T>;
  } catch {
    return null;
  }
}

function writeStored<T>(file: string, value: Stored<T>) {
  try {
    const tmp = `${file}.${process.pid}.tmp`;
    writeFileSync(tmp, JSON.stringify(value));
    renameSync(tmp, file);
  } catch {}
}

function lockAge(lock: string, now: number) {
  try {
    return now - statSync(lock).mtimeMs;
  } catch {
    return null;
  }
}

function claim(lock: string, now: number, staleMs: number) {
  const age = lockAge(lock, now);
  if (age !== null && age > staleMs) {
    try {
      rmSync(lock, { force: true });
    } catch {}
  }
  try {
    closeSync(openSync(lock, "wx"));
    return true;
  } catch {
    return false;
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function buildMemo<T>(key: string, load: () => Promise<T>, opts: MemoOptions = {}): Promise<T> {
  const loadMs = opts.loadMs ?? LOAD_MS;
  const bounded = () => withDeadline(load, loadMs, `build-memo ${key}`);
  if (!isBuildPhase()) return bounded();
  const now = opts.now ?? Date.now;
  const dir = opts.dir ?? memoDir();
  try {
    mkdirSync(dir, { recursive: true });
  } catch {
    return bounded();
  }
  const file = path.join(dir, `${key}-${process.ppid}.json`);
  const lock = `${file}.lock`;
  const unwrap = (s: Stored<T>) => {
    if (s.ok) return s.value;
    if (s.deadline) throw new DeadlineError(s.deadline.label, s.deadline.ms);
    throw new Error(s.error);
  };
  const ready = readStored<T>(file, now());
  if (ready) return unwrap(ready);
  const own = async () => {
    try {
      const value = await bounded();
      writeStored(file, { ok: true, value });
      return value;
    } catch (err) {
      writeStored(file, { ok: false, error: err instanceof Error ? err.message : String(err), ...(isDeadlineError(err) ? { deadline: { label: err.label, ms: err.ms } } : {}) });
      throw err;
    } finally {
      try {
        rmSync(lock, { force: true });
      } catch {}
    }
  };
  const staleMs = opts.lockStaleMs ?? LOCK_STALE_MS;
  if (claim(lock, now(), staleMs)) return own();
  const until = now() + (opts.waitMs ?? WAIT_MS);
  while (now() < until) {
    await sleep(POLL_MS);
    const s = readStored<T>(file, now());
    if (s) return unwrap(s);
    if (claim(lock, now(), staleMs)) return own();
  }
  return bounded();
}
