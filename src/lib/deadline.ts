export class DeadlineError extends Error {
  readonly label: string;
  readonly ms: number;
  constructor(label: string, ms: number) {
    super(`${label} melewati batas ${ms}ms`);
    this.name = "DeadlineError";
    this.label = label;
    this.ms = ms;
  }
}

export function isDeadlineError(err: unknown): err is DeadlineError {
  return err instanceof DeadlineError || (typeof err === "object" && err !== null && (err as { name?: unknown }).name === "DeadlineError");
}

export function withDeadline<T>(work: Promise<T> | (() => Promise<T>), ms: number, label: string): Promise<T> {
  let task: Promise<T>;
  try {
    task = typeof work === "function" ? work() : work;
  } catch (err) {
    return Promise.reject(err);
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new DeadlineError(label, ms)), ms);
    (timer as { unref?: () => void }).unref?.();
    task.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}
