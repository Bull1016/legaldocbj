import path from "node:path"
import { and, eq, sql } from "drizzle-orm"
import { migrate } from "drizzle-orm/node-postgres/migrator"
import { db } from "@/lib/db"
import { company, documentField, documentOffer, documentType, request, subscription, user } from "@/lib/db/schema"

let migrated = false

/** Applique les migrations (une fois) puis vide toutes les tables. */
export async function resetDatabase() {
  if (!migrated) {
    await migrate(db, { migrationsFolder: path.resolve(__dirname, "../../drizzle") })
    migrated = true
  }
  await db.execute(sql`
    TRUNCATE "audit_log", "testimonial", "team_member", "invoice", "invoice_counter", "payment", "request_event", "request_value", "request_act", "request_deliverable", "request_message", "request_message_notification", "request", "document_type_template", "document_fee", "document_option", "document_offer", "document_field", "document_field_group", "document_step",
      "document_type", "obligation", "subscription", "company", "legal_advice", "legal_template",
      "resource_article", "category", "rateLimit", "twoFactor", "session", "account", "verification", "email_preference", "user"
    RESTART IDENTITY CASCADE
  `)
}

export type TestUser = { id: string; name: string; email: string; role: string; twoFactorEnabled: boolean }

export async function createUser(role: "client" | "agent" | "admin" = "client", name = `User ${role}`): Promise<TestUser> {
  const id = `${role}-${crypto.randomUUID()}`
  const [row] = await db
    .insert(user)
    .values({ id, name, email: `${id}@test.local`, role, emailVerified: true, twoFactorEnabled: role !== "client" })
    .returning()
  return { id: row.id, name: row.name, email: row.email, role: row.role, twoFactorEnabled: row.twoFactorEnabled }
}

export async function createDocumentType(price = 5000) {
  const [row] = await db
    .insert(documentType)
    .values({ name: "Casier judiciaire", slug: `casier-${crypto.randomUUID().slice(0, 8)}`, price, createdBy: "test" })
    .returning()
  // Comme la migration 0008 et la création depuis le back-office : une formule « Standard ».
  await db.insert(documentOffer).values({ documentTypeId: row.id, key: "standard", name: "Standard", price, highlight: true })
  return row
}

export async function addField(documentTypeId: number, values: Partial<typeof documentField.$inferInsert> = {}) {
  const [row] = await db
    .insert(documentField)
    .values({ documentTypeId, label: "Nom", fieldKey: `k_${crypto.randomUUID().slice(0, 6)}`, fieldType: "text", required: true, ...values })
    .returning()
  return row
}

/** Demande rattachée à la formule « Standard », montant figé comme après la migration 0008. */
export async function createRequest(userId: string, documentTypeId: number, status = "draft") {
  const [offer] = await db
    .select()
    .from(documentOffer)
    .where(and(eq(documentOffer.documentTypeId, documentTypeId), eq(documentOffer.key, "standard")))
    .limit(1)
  const price = offer?.price ?? 0
  const [row] = await db
    .insert(request)
    .values({
      reference: `LDB-T-${crypto.randomUUID().slice(0, 8)}`,
      userId,
      documentTypeId,
      status,
      offerId: offer?.id ?? null,
      pricing: offer ? { offer: { key: offer.key, name: offer.name, price }, options: [], fees: [] } : null,
      servicesAmount: price,
      totalAmount: price,
    })
    .returning()
  return row
}

export async function createSubscription(userId: string, status = "pending") {
  const [c] = await db.insert(company).values({ userId, name: "Test SARL", legalForm: "SARL" }).returning()
  const [s] = await db
    .insert(subscription)
    .values({ companyId: c.id, userId, plan: "starter", status, price: 15000 })
    .returning()
  return { company: c, subscription: s }
}
