import { execFileSync } from "node:child_process"

export default function globalSetup() {
  execFileSync("npx", ["tsx", "tests/e2e/prepare-db.ts"], {
    stdio: "inherit",
    env: { ...process.env, DATABASE_URL: process.env.E2E_DATABASE_URL, RESEND_API_KEY: "" },
  })
}
