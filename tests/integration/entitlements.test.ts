import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { company, documentOffer, documentType, legalAdvice, payment, request, subscription } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { createLegalAdviceAction } from "@/app/actions/legal-advice"
import { createRequest } from "@/app/actions/requests"
import { adminSaveOffers } from "@/app/actions/offers"
import { adminGetRequests, staffGetLegalAdvice } from "@/lib/admin-queries"
import { getConsultationQuota, getEntitlements } from "@/lib/entitlements"
import { addDays } from "@/lib/plans"
import { createDocumentType, createRequest as insertRequest, createUser, resetDatabase, type TestUser } from "./helpers"

const session = vi.hoisted(() => ({ current: null as null | TestUser }))
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => session.current,
  requireUser: async () => {
    const { ActionError } = await import("@/lib/action-error")
    if (!session.current) throw new ActionError("Vous devez être connecté")
    return session.current
  },
}))

beforeEach(async () => {
  await resetDatabase()
  session.current = null
})

/** Abonnement actif (ou échu si `daysLeft` < 0, statut encore `active` avant le cron). */
async function subscribe(userId: string, plan: "starter" | "pro", { daysLeft = 20, status = "active" } = {}) {
  const [c] = await db.insert(company).values({ userId, name: "Test SARL", legalForm: "SARL" }).returning()
  const now = new Date()
  const [s] = await db
    .insert(subscription)
    .values({
      companyId: c.id,
      userId,
      plan,
      status,
      price: plan === "pro" ? 35000 : 15000,
      startDate: addDays(now, daysLeft - 30),
      endDate: addDays(now, daysLeft),
    })
    .returning()
  return s
}

const question = { subject: "Cession de parts", category: "Droit des Sociétés / OHADA", description: "Ma situation…" }

describe("quota de consultations", () => {
  it("Pack Confort : une consultation par période, puis refus avec message", async () => {
    const client = await createUser("client")
    await subscribe(client.id, "starter")
    session.current = client

    const first = await createLegalAdviceAction(question)
    expect(first.success).toBe(true)
    const second = await createLegalAdviceAction(question)
    expect(second).toMatchObject({ success: false, code: "quota_reached", error: expect.stringContaining("Pack Sérénité Pro") })
    expect(await db.select().from(legalAdvice).where(eq(legalAdvice.userId, client.id))).toHaveLength(1)

    const quota = await getConsultationQuota(client.id)
    expect(quota).toMatchObject({ limit: 1, used: 1, remaining: 0 })
  })

  it("une consultation d'une période précédente ne compte plus", async () => {
    const client = await createUser("client")
    const sub = await subscribe(client.id, "starter", { daysLeft: 5 })
    // Abonnement renouvelé : commencé il y a 55 jours, période en cours depuis 25 jours.
    await db.update(subscription).set({ startDate: addDays(new Date(), -55) }).where(eq(subscription.id, sub.id))
    await db.insert(legalAdvice).values({ ...question, userId: client.id, createdAt: addDays(new Date(), -40) })
    session.current = client
    expect((await createLegalAdviceAction(question)).success).toBe(true)
  })

  it("Pack Sérénité Pro : consultations illimitées", async () => {
    const client = await createUser("client")
    await subscribe(client.id, "pro")
    session.current = client
    for (let i = 0; i < 3; i++) expect((await createLegalAdviceAction(question)).success).toBe(true)
    expect((await getConsultationQuota(client.id)).remaining).toBeNull()
  })

  it("sans abonnement ou avec un abonnement échu : refus", async () => {
    const none = await createUser("client")
    session.current = none
    expect(await createLegalAdviceAction(question)).toMatchObject({ success: false, code: "quota_reached" })

    const expired = await createUser("client")
    // Échéance passée mais statut encore « active » (le cron n'est pas passé) : aucun droit.
    await subscribe(expired.id, "pro", { daysLeft: -1 })
    session.current = expired
    expect(await createLegalAdviceAction(question)).toMatchObject({ success: false, code: "quota_reached" })
    expect(await getEntitlements(expired.id)).toMatchObject({ plan: null, priority: false, templateLibrary: false })
  })
})

describe("formalités incluses", () => {
  /** Démarche dont la formule « Standard » est incluse à partir du Pack Sérénité Pro. */
  async function includedService(fee = 15000) {
    const type = await createDocumentType(40000)
    const admin = await createUser("admin")
    session.current = admin
    const saved = await adminSaveOffers(type.publicId, {
      offers: [
        {
          key: "standard",
          name: "Standard",
          price: 40000,
          includedFromPlan: "pro",
          fees: fee ? [{ label: "Greffe", amount: fee, payee: "Greffe" }] : [],
        },
      ],
      options: [],
    })
    if (!saved.ok) throw new Error(saved.error)
    session.current = null
    return type
  }

  async function requestRow(publicId: string) {
    const [row] = await db.select().from(request).where(eq(request.publicId, publicId))
    return row
  }

  it("enregistre l'offre d'inclusion et refuse une offre inconnue", async () => {
    const type = await includedService()
    const [offer] = await db.select().from(documentOffer).where(eq(documentOffer.documentTypeId, type.id))
    expect(offer.includedFromPlan).toBe("pro")

    session.current = await createUser("admin")
    const invalid = await adminSaveOffers(type.publicId, {
      offers: [{ key: "standard", name: "Standard", price: 40000, includedFromPlan: "gold" }],
      options: [],
    })
    expect(invalid.ok).toBe(false)
    // Prix d'appel public : les honoraires du catalogue, frais compris.
    const [docType] = await db.select().from(documentType).where(eq(documentType.id, type.id))
    expect(docType.price).toBe(55000)
  })

  it("abonné Pro : honoraires à 0, frais légaux payés", async () => {
    const type = await includedService()
    const client = await createUser("client")
    await subscribe(client.id, "pro")
    session.current = client

    const created = await createRequest({ documentTypeId: type.publicId, values: [], offer: "standard", submit: true })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const row = await requestRow(created.data.id)
    expect(row).toMatchObject({ servicesAmount: 0, feesAmount: 15000, totalAmount: 15000 })
    expect(row.pricing?.offer).toMatchObject({ price: 0, includedBy: { plan: "pro", listPrice: 40000 } })
    const [pending] = await db.select().from(payment).where(eq(payment.requestId, row.id))
    expect(pending.amount).toBe(15000)
  })

  it("abonné Pro sans frais légaux : soumise sans paiement des honoraires", async () => {
    const type = await includedService(0)
    const client = await createUser("client")
    await subscribe(client.id, "pro")
    session.current = client

    const created = await createRequest({ documentTypeId: type.publicId, values: [], submit: true })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.data.paymentUrl).toBeUndefined()
    const row = await requestRow(created.data.id)
    expect(row).toMatchObject({ status: "submitted", totalAmount: 0 })
    expect(await db.select().from(payment).where(eq(payment.requestId, row.id))).toHaveLength(0)
  })

  it("offre inférieure ou abonnement échu : prix plein", async () => {
    const type = await includedService()
    const starter = await createUser("client")
    await subscribe(starter.id, "starter")
    session.current = starter
    const a = await createRequest({ documentTypeId: type.publicId, values: [], submit: false })
    expect(a.ok && (await requestRow(a.data.id)).totalAmount).toBe(55000)

    const expired = await createUser("client")
    await subscribe(expired.id, "pro", { daysLeft: -1 })
    session.current = expired
    const b = await createRequest({ documentTypeId: type.publicId, values: [], submit: false })
    expect(b.ok && (await requestRow(b.data.id))).toMatchObject({ servicesAmount: 40000, totalAmount: 55000 })
  })
})

describe("priorité dans le back-office", () => {
  it("les demandes et consultations à traiter des clients Pro passent en tête", async () => {
    const type = await createDocumentType(5000)
    const regular = await createUser("client", "Client simple")
    const pro = await createUser("client", "Client Pro")
    await subscribe(pro.id, "pro")

    const proRequest = await insertRequest(pro.id, type.id, "submitted")
    const proDone = await insertRequest(pro.id, type.id, "completed")
    // Plus récentes, mais d'un client sans priorité.
    const recent = await insertRequest(regular.id, type.id, "submitted")
    await db.update(request).set({ createdAt: addDays(new Date(), -2) }).where(eq(request.id, proRequest.id))
    await db.update(request).set({ createdAt: addDays(new Date(), -3) }).where(eq(request.id, proDone.id))

    await db.insert(legalAdvice).values([
      { ...question, userId: pro.id, createdAt: addDays(new Date(), -1) },
      { ...question, subject: "Récente", userId: regular.id },
    ])

    session.current = await createUser("agent")
    const rows = await adminGetRequests()
    expect(rows.map((r) => r.reference)).toEqual([proRequest.reference, recent.reference, proDone.reference])
    expect(rows.map((r) => r.priority)).toEqual([true, false, true])

    const advice = await staffGetLegalAdvice()
    expect(advice.rows.map((r) => [r.clientName, r.priority])).toEqual([
      ["Client Pro", true],
      ["Client simple", false],
    ])
  })
})
