import { defineConfig, devices } from "@playwright/test";
import { E2E, serverEnv } from "./e2e/env";

export default defineConfig({
  testDir: "./e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: E2E.baseURL,
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
    reducedMotion: "reduce",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "mobile", use: { ...devices["Desktop Chrome"], viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } } },
  ],
  webServer: process.env.E2E_REUSE_SERVER === "1" ? undefined : {
    command: `npx next build && npx next start -p ${E2E.port} -H 127.0.0.1`,
    url: `${E2E.baseURL}/`,
    timeout: 900_000,
    reuseExistingServer: false,
    env: serverEnv(),
    stdout: "pipe",
    stderr: "pipe",
  },
});
