import { spawn } from "node:child_process";
import { E2E, serverEnv } from "./env";

const env = { ...serverEnv(), NEXT_DIST_DIR: ".next-e2e-dev" };
const child = spawn("npx", ["next", "dev", "-p", String(E2E.port), "-H", "127.0.0.1"], { env: env as unknown as NodeJS.ProcessEnv, stdio: "inherit", shell: true });
child.on("exit", (code) => process.exit(code ?? 0));
