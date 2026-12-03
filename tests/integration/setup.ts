import { vi } from "vitest"

// Base dédiée aux tests, vidée entre les fichiers : jamais une base partagée.
const url = process.env.TEST_DATABASE_URL
if (!url) {
  throw new Error("TEST_DATABASE_URL manquant (ex : postgresql://test@127.0.0.1:54329/legaldoc_test)")
}
const host = new URL(url).hostname
if (!["localhost", "127.0.0.1", "::1", "postgres"].includes(host) && process.env.ALLOW_REMOTE_TEST_DB !== "true") {
  throw new Error(`Refus d'exécuter les tests d'intégration sur ${host} : ils vident les tables.`)
}

process.env.DATABASE_URL = url
process.env.FEDAPAY_ENVIRONMENT = "sandbox"
process.env.FEDAPAY_SECRET_KEY = ""
process.env.FEDAPAY_WEBHOOK_SECRET = "wh_test_secret"
process.env.CRON_SECRET = "cron_test_secret"
process.env.RESEND_API_KEY = ""
process.env.NEXT_PUBLIC_APP_URL = "http://localhost:3000"

// Hors du runtime Next : pas de cache de rendu à invalider.
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), revalidateTag: vi.fn() }))
// Les e-mails sont simulés (pas de clé Resend) : on coupe aussi les logs.
vi.spyOn(console, "log").mockImplementation(() => {})
