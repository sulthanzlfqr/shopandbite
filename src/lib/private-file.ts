export const INLINE_FILE_MAX = 4 * 1024 * 1024;

export function wantsInlineFile(url: string) {
  return new URL(url, "http://localhost").searchParams.get("as") === "file";
}

export function inlineFilePath(path: string) {
  return `${path}${path.includes("?") ? "&" : "?"}as=file`;
}

export type PrivateImageStep = "file" | "url" | "failed";

export function nextPrivateImageStep(step: PrivateImageStep, error: { status: number } | null): PrivateImageStep {
  if (!error) return step;
  if (step === "file" && (error.status === 413 || error.status === 0 || error.status >= 500)) return "url";
  return "failed";
}
