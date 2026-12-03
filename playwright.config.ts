import { defineConfig, devices } from "@playwright/test"

// Tests de bout en bout sur une base PostgreSQL locale dédiée (vidée à chaque lancement).
const databaseUrl = process.env.E2E_DATABASE_URL
if (!databaseUrl) throw new Error("E2E_DATABASE_URL manquant (base locale dédiée, elle est vidée)")
const host = new URL(databaseUrl).hostname
if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(host)) {
  throw new Error(`Refus de lancer les tests E2E sur ${host} : la base est vidée.`)
}

const PORT = Number(process.env.E2E_PORT ?? 3200)
const baseURL = `http://localhost:${PORT}`

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { baseURL, trace: "retain-on-failure", locale: "fr-FR" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // Mode développement : le paiement simulé (sandbox sans clé) est refusé en production.
    command: `pnpm dev -p ${PORT}`,
    // Sonde sans dépendance aux tables : le serveur démarre avant globalSetup (qui migre la base).
    url: `${baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      DATABASE_URL: databaseUrl,
      BETTER_AUTH_URL: baseURL,
      NEXT_PUBLIC_APP_URL: baseURL,
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "e2e-secret-not-used-elsewhere-0123456789",
      FEDAPAY_ENVIRONMENT: "sandbox",
      FEDAPAY_SECRET_KEY: "",
      FEDAPAY_WEBHOOK_SECRET: "wh_e2e",
      RESEND_API_KEY: "",
      BLOB_READ_WRITE_TOKEN: "",
      CRON_SECRET: "cron_e2e",
      STAFF_2FA_OPTIONAL: "true",
    },
  },
})
