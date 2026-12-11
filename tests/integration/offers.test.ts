import { createHmac } from "node:crypto"
import { and, eq } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { auditLog, documentFee, documentOffer, documentOption, documentType, invoice, payment, request } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { createRequest, submitRequest, updateRequest } from "@/app/actions/requests"
import { adminSaveOffers } from "@/app/actions/offers"
import { adminCreateDocumentType } from "@/app/actions/admin"
import { POST as webhook } from "@/app/api/webhooks/fedapay/route"
import { PaymentAmountMismatchError, processPaymentSuccess } from "@/lib/fedapay"
import { createDocumentType, createUser, resetDatabase, type TestUser } from "./helpers"

const session = vi.hoisted(() => ({ current: null as null | TestUser }))
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => session.current,
  requireUser: async () => {
    const { ActionError } = await import("@/lib/action-error")
    if (!session.current) throw new ActionError("Vous devez être connecté")
    return session.current
  },
}))

const alerts = vi.hoisted(() => ({ sent: [] as { key: string; details: unknown }[] }))
vi.mock("@/lib/alerts", () => ({
  alertOps: vi.fn(async (key: string, _message: string, details: unknown) => {
    alerts.sent.push({ key, details })
  }),
}))

beforeEach(async () => {
  await resetDatabase()
  session.current = null
  alerts.sent = []
  delete process.env.INVOICE_VAT_RATE
})

afterEach(() => {
  delete process.env.INVOICE_VAT_RATE
})

const offersPayload = {
  offers: [
    {
      key: "essentiel",
      name: "Essentiel",
      price: 35000,
      fees: [{ label: "Formalités", amount: 17000, payee: "APIEx" }],
    },
    {
      key: "standard",
      name: "Standard",
      price: 50000,
      highlight: true,
      fees: [{ label: "Formalités", amount: 17000, payee: "APIEx" }],
    },
    { key: "express", name: "Express", price: 75000, fees: [] },
  ],
  options: [
    { key: "domiciliation", name: "Domiciliation", price: 30000 },
    { key: "annonce", name: "Annonce légale", price: 15000, offerKeys: ["essentiel", "standard"] },
  ],
}

/** Démarche « création » avec trois formules et deux options, enregistrées par un admin. */
async function companyCreation() {
  const type = await createDocumentType(50000)
  const admin = await createUser("admin")
  session.current = admin
  const saved = await adminSaveOffers(type.publicId, offersPayload)
  if (!saved.ok) throw new Error(saved.error)
  session.current = null
  return { type, admin }
}

async function asClient() {
  const client = await createUser("client")
  session.current = client
  return client
}

async function requestRow(publicId: string) {
  const [row] = await db.select().from(request).where(eq(request.publicId, publicId))
  return row
}

async function pendingPayment(requestId: number) {
  const [row] = await db
    .select()
    .from(payment)
    .where(and(eq(payment.requestId, requestId), eq(payment.status, "pending")))
  return row
}

describe("montant d'une demande", () => {
  it("calcule le total côté serveur et ignore un montant envoyé par le client", async () => {
    const { type } = await companyCreation()
    await asClient()
    const created = await createRequest({
      documentTypeId: type.publicId,
      values: [],
      offer: "standard",
      options: ["annonce", "domiciliation"],
      submit: true,
      // Champs falsifiés : inconnus du schéma, donc ignorés.
      totalAmount: 1,
      amount: 1,
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    expect(created.data.paymentUrl).toContain("simulated=true")

    const row = await requestRow(created.data.id)
    expect(row).toMatchObject({ servicesAmount: 50000, optionsAmount: 45000, feesAmount: 17000, totalAmount: 112000 })
    expect(row.pricing?.offer.key).toBe("standard")
    expect(row.pricing?.options.map((o) => o.key)).toEqual(["domiciliation", "annonce"])
    expect((await pendingPayment(row.id)).amount).toBe(112000)
  })

  it("refuse une formule inconnue et une option incompatible", async () => {
    const { type } = await companyCreation()
    await asClient()
    const unknown = await createRequest({ documentTypeId: type.publicId, values: [], offer: "premium", submit: false })
    expect(unknown).toEqual({ ok: false, error: "La formule choisie n'est pas disponible" })
    const incompatible = await createRequest({
      documentTypeId: type.publicId,
      values: [],
      offer: "express",
      options: ["annonce"],
      submit: false,
    })
    expect(incompatible.ok).toBe(false)
    if (!incompatible.ok) expect(incompatible.error).toMatch(/Annonce légale/)
    expect(await db.select().from(request)).toHaveLength(0)
  })

  it("sans formule choisie, prend la formule mise en avant", async () => {
    const { type } = await companyCreation()
    await asClient()
    const created = await createRequest({ documentTypeId: type.publicId, values: [], submit: false })
    if (!created.ok) throw new Error(created.error)
    expect((await requestRow(created.data.id)).totalAmount).toBe(67000)
  })

  it("recalcule le brouillon au changement d'option et de tarif, et annule l'ancien paiement", async () => {
    const { type, admin } = await companyCreation()
    const client = await asClient()
    const created = await createRequest({ documentTypeId: type.publicId, values: [], offer: "essentiel", submit: true })
    if (!created.ok) throw new Error(created.error)
    const { id: reqId } = await requestRow(created.data.id)
    const first = await pendingPayment(reqId)
    expect(first.amount).toBe(52000)

    // Le client ajoute une option avant de payer.
    const updated = await updateRequest({ id: created.data.id, values: [], offer: "essentiel", options: ["annonce"], submit: true })
    expect(updated.ok).toBe(true)
    expect((await requestRow(created.data.id)).totalAmount).toBe(67000)
    const [old] = await db.select().from(payment).where(eq(payment.id, first.id))
    expect(old.status).toBe("canceled")
    expect((await pendingPayment(reqId)).amount).toBe(67000)

    // L'admin augmente les honoraires : la soumission suivante recalcule sur la sélection enregistrée.
    session.current = admin
    const raised = structuredClone(offersPayload)
    raised.offers[0].price = 40000
    expect((await adminSaveOffers(type.publicId, raised)).ok).toBe(true)
    session.current = client
    expect((await submitRequest(created.data.id)).ok).toBe(true)
    expect((await requestRow(created.data.id)).totalAmount).toBe(72000)
    expect((await pendingPayment(reqId)).amount).toBe(72000)
  })

  it("une fois payé, le montant reste figé", async () => {
    const { type, admin } = await companyCreation()
    const client = await asClient()
    const created = await createRequest({ documentTypeId: type.publicId, values: [], offer: "express", submit: true })
    if (!created.ok) throw new Error(created.error)
    const row = await requestRow(created.data.id)
    await processPaymentSuccess({ reference: (await pendingPayment(row.id)).reference })

    session.current = admin
    const cheaper = structuredClone(offersPayload)
    cheaper.offers[2].price = 1000
    expect((await adminSaveOffers(type.publicId, cheaper)).ok).toBe(true)

    // « Infos requises » : le client peut modifier ses réponses, pas sa formule.
    await db.update(request).set({ status: "need_info" }).where(eq(request.id, row.id))
    session.current = client
    const resubmitted = await updateRequest({ id: created.data.id, values: [], offer: "essentiel", submit: true })
    expect(resubmitted.ok).toBe(true)
    const after = await requestRow(created.data.id)
    expect(after).toMatchObject({ status: "submitted", totalAmount: 75000 })
    expect(after.pricing?.offer.key).toBe("express")
    expect(await db.select().from(payment)).toHaveLength(1)
  })

  it("démarche gratuite : soumise sans paiement", async () => {
    const type = await createDocumentType(0)
    await asClient()
    const created = await createRequest({ documentTypeId: type.publicId, values: [], submit: true })
    if (!created.ok) throw new Error(created.error)
    expect(created.data.paymentUrl).toBeUndefined()
    expect(await requestRow(created.data.id)).toMatchObject({ status: "submitted", totalAmount: 0 })
  })

  it("refuse une démarche sans formule active", async () => {
    const type = await createDocumentType(5000)
    await db.update(documentOffer).set({ active: false }).where(eq(documentOffer.documentTypeId, type.id))
    await asClient()
    const created = await createRequest({ documentTypeId: type.publicId, values: [], submit: false })
    expect(created.ok).toBe(false)
  })
})

describe("paiement et total figé", () => {
  function signedWebhook(reference: string, amount: number) {
    const raw = JSON.stringify({
      name: "transaction.approved",
      entity: { id: 7, status: "approved", amount, currency: { iso: "XOF" }, custom_metadata: { paymentReference: reference } },
    })
    const t = Math.floor(Date.now() / 1000)
    const s = createHmac("sha256", "wh_test_secret").update(`${t}.${raw}`).digest("hex")
    return new Request("http://localhost/api/webhooks/fedapay", {
      method: "POST",
      headers: { "x-fedapay-signature": `t=${t},s=${s}` },
      body: raw,
    })
  }

  it("refuse de valider un paiement différent du total figé, alerte et ne consomme aucun numéro de reçu", async () => {
    const { type } = await companyCreation()
    await asClient()
    const created = await createRequest({ documentTypeId: type.publicId, values: [], offer: "essentiel", submit: true })
    if (!created.ok) throw new Error(created.error)
    const row = await requestRow(created.data.id)
    const stale = await pendingPayment(row.id)

    // La sélection change en base sans nouveau paiement (ex. lien de paiement d'une ancienne sélection).
    await db
      .update(request)
      .set({ optionsAmount: 15000, totalAmount: 67000 })
      .where(eq(request.id, row.id))

    await expect(processPaymentSuccess({ reference: stale.reference })).rejects.toBeInstanceOf(PaymentAmountMismatchError)
    const res = await webhook(signedWebhook(stale.reference, 52000))
    expect(res.status).toBe(400)
    expect(alerts.sent.map((a) => a.key)).toContain("fedapay-total-demande-incoherent")
    expect((await requestRow(created.data.id)).paymentStatus).not.toBe("paid")
    expect(await db.select().from(invoice)).toHaveLength(0)
  })

  it("le reçu détaille honoraires, options et frais légaux ; la TVA ne porte pas sur les frais", async () => {
    process.env.INVOICE_VAT_RATE = "18"
    const { type } = await companyCreation()
    await asClient()
    const created = await createRequest({
      documentTypeId: type.publicId,
      values: [],
      offer: "standard",
      options: ["annonce"],
      submit: true,
    })
    if (!created.ok) throw new Error(created.error)
    const row = await requestRow(created.data.id)
    const res = await webhook(signedWebhook((await pendingPayment(row.id)).reference, 82000))
    expect(res.status).toBe(200)

    const [issued] = await db.select().from(invoice).where(eq(invoice.requestId, row.id))
    expect(issued.lines.map((l) => [l.kind, l.amount])).toEqual([
      ["service", 50000],
      ["option", 15000],
      ["legal_fee", 17000],
    ])
    expect(issued.lines[0].label).toContain("formule Standard")
    expect(issued.lines[2].label).toContain("APIEx")
    // TVA extraite des 65 000 d'honoraires et d'options seulement.
    expect(issued.total).toBe(82000)
    expect(issued.taxAmount).toBe(65000 - Math.round((65000 * 100) / 118))
    expect(issued.subtotal + issued.taxAmount).toBe(82000)
  })
})

describe("back-office des formules", () => {
  it("réservé aux administrateurs", async () => {
    const type = await createDocumentType(5000)
    session.current = await createUser("agent")
    expect((await adminSaveOffers(type.publicId, offersPayload)).ok).toBe(false)
    session.current = await createUser("client")
    expect((await adminSaveOffers(type.publicId, offersPayload)).ok).toBe(false)
  })

  it("enregistre formules, frais et options, recalcule le prix d'appel et journalise", async () => {
    const { type } = await companyCreation()
    const offers = await db.select().from(documentOffer).where(eq(documentOffer.documentTypeId, type.id))
    expect(offers.map((o) => o.key).sort()).toEqual(["essentiel", "express", "standard"])
    expect(await db.select().from(documentFee)).toHaveLength(2)
    expect(await db.select().from(documentOption)).toHaveLength(2)
    const [updated] = await db.select().from(documentType).where(eq(documentType.id, type.id))
    expect(updated.price).toBe(52000)
    const logs = await db.select().from(auditLog).where(eq(auditLog.action, "DOCUMENT_OFFERS_UPDATED"))
    expect(logs).toHaveLength(1)
  })

  it("archive une formule retirée déjà choisie, supprime les autres", async () => {
    const { type, admin } = await companyCreation()
    await asClient()
    const created = await createRequest({ documentTypeId: type.publicId, values: [], offer: "express", submit: false })
    if (!created.ok) throw new Error(created.error)

    session.current = admin
    const reduced = { offers: [offersPayload.offers[1]], options: [] }
    expect((await adminSaveOffers(type.publicId, reduced)).ok).toBe(true)
    const rows = await db.select().from(documentOffer).where(eq(documentOffer.documentTypeId, type.id))
    expect(rows.map((o) => [o.key, o.archived]).sort()).toEqual([
      ["express", true],
      ["standard", false],
    ])
    expect(await db.select().from(documentOption)).toHaveLength(0)
    // La demande garde son montant figé.
    expect((await requestRow(created.data.id)).totalAmount).toBe(75000)
  })

  it("refuse un ensemble incohérent", async () => {
    const type = await createDocumentType(5000)
    session.current = await createUser("admin")
    const noActive = await adminSaveOffers(type.publicId, { offers: [{ ...offersPayload.offers[0], active: false }], options: [] })
    expect(noActive.ok).toBe(false)
    const badOption = await adminSaveOffers(type.publicId, {
      offers: [offersPayload.offers[0]],
      options: [{ key: "x", name: "X", price: 10, offerKeys: ["premium"] }],
    })
    expect(badOption.ok).toBe(false)
  })

  it("une démarche créée depuis le back-office reçoit une formule Standard", async () => {
    session.current = await createUser("admin")
    const created = await adminCreateDocumentType({ name: "Bail", slug: "bail", price: 20000, active: true })
    if (!created.ok) throw new Error(created.error)
    const [type] = await db.select().from(documentType).where(eq(documentType.publicId, created.data.id))
    const offers = await db.select().from(documentOffer).where(eq(documentOffer.documentTypeId, type.id))
    expect(offers).toMatchObject([{ key: "standard", price: 20000, active: true }])
  })
})
