// Prépare la base E2E : migrations, remise à zéro, données de démonstration, comptes de test.
// Lancé par global-setup.ts avec `tsx` (DATABASE_URL = E2E_DATABASE_URL).
import path from "node:path"
import { eq, sql } from "drizzle-orm"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { auth } from "@/lib/auth"
import { db, pool } from "@/lib/db"
import { user } from "@/lib/db/schema"
import { seedDatabase } from "@/lib/db/seed"
import { E2E_USERS } from "./users"

async function main() {
  await migrate(db, { migrationsFolder: path.resolve(process.cwd(), "drizzle") })
  await db.execute(sql`
    TRUNCATE "audit_log", "testimonial", "team_member", "invoice", "invoice_counter", "payment", "request_event", "request_value", "request_act", "request_deliverable", "request_message", "request_message_notification", "request", "document_type_template", "document_fee", "document_option", "document_offer", "document_field", "document_field_group", "document_step",
      "document_type", "obligation", "subscription", "company", "legal_advice", "legal_template",
      "resource_article", "category", "rateLimit", "twoFactor", "session", "account", "verification", "email_preference", "user"
    RESTART IDENTITY CASCADE
  `)
  await seedDatabase()

  const ctx = await auth.$context
  for (const account of Object.values(E2E_USERS)) {
    const created = await ctx.internalAdapter.createUser(
      { email: account.email, name: account.name, emailVerified: true },
      { method: "email-password" }
    )
    await ctx.internalAdapter.linkAccount({
      userId: created.id,
      providerId: "credential",
      accountId: created.id,
      password: await ctx.password.hash(account.password),
    })
    await db.update(user).set({ role: account.role }).where(eq(user.id, created.id))
  }
}

main()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() => pool.end())
