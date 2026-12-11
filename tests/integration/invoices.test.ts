import { eq } from "drizzle-orm"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { auditLog, company, invoice, invoiceCounter, payment } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { GET as downloadInvoice } from "@/app/api/invoices/[id]/route"
import { GET as dailyCron } from "@/app/api/cron/daily/route"
import { GET as retentionCron } from "@/app/api/cron/data-retention/route"
import { createFedaPayTransaction, processPaymentSuccess, startRequestPayment } from "@/lib/fedapay"
import { formatInvoiceNumber, invoiceYear } from "@/lib/invoice-format"
import { getMyInvoices } from "@/lib/queries"
import { createDocumentType, createRequest, createSubscription, createUser, resetDatabase, type TestUser } from "./helpers"

const session = vi.hoisted(() => ({ current: null as null | TestUser }))
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => session.current,
  requireUser: async () => {
    const { ActionError } = await import("@/lib/action-error")
    if (!session.current) throw new ActionError("Vous devez être connecté")
    return session.current
  },
}))
vi.mock("@/lib/notifications", () => ({
  notifyPaymentConfirmed: vi.fn(async () => undefined),
  notifySubscriptionExpiring: vi.fn(async () => undefined),
  notifyObligationDue: vi.fn(async () => undefined),
}))
vi.mock("@vercel/blob", () => ({ del: vi.fn(async () => undefined) }))

beforeEach(async () => {
  await resetDatabase()
  session.current = null
  vi.clearAllMocks()
})
afterEach(() => {
  delete process.env.INVOICE_VAT_RATE
  delete process.env.COMPANY_IFU
})

const year = () => invoiceYear(new Date())

async function paidRequest(price = 5000, client?: TestUser) {
  const owner = client ?? (await createUser())
  const type = await createDocumentType(price)
  const req = await createRequest(owner.id, type.id)
  const started = await startRequestPayment({ requestId: req.id, user: owner })
  if (!started.success) throw new Error(started.error)
  await processPaymentSuccess({ reference: started.reference, transactionId: "T1", mode: "mtn" })
  const [row] = await db.select().from(invoice).where(eq(invoice.paymentReference, started.reference))
  return { client: owner, req, reference: started.reference, invoice: row }
}

function invoiceRequest(id: string) {
  return downloadInvoice(new Request(`http://localhost/api/invoices/${id}`), { params: Promise.resolve({ id }) })
}

describe("émission des reçus", () => {
  it("émet un reçu numéroté dans la transaction du paiement, avec l'instantané du client", async () => {
    process.env.COMPANY_IFU = "3202600000000"
    const { client, req, reference, invoice: inv } = await paidRequest(5000)
    expect(inv).toMatchObject({
      number: formatInvoiceNumber(year(), 1),
      userId: client.id,
      requestId: req.id,
      customerName: client.name,
      customerEmail: client.email,
      subtotal: 5000,
      taxRate: 0,
      taxAmount: 0,
      total: 5000,
      paymentReference: reference,
      paymentMode: "mtn",
    })
    expect(inv.issuer).toMatchObject({ ifu: "3202600000000" })
    expect(inv.lines).toEqual([
      expect.objectContaining({ kind: "service", amount: 5000, label: expect.stringContaining(req.reference) }),
    ])
    const [audit] = await db.select().from(auditLog).where(eq(auditLog.action, "PAYMENT_APPROVED"))
    expect(JSON.parse(audit.details ?? "{}")).toMatchObject({ invoiceNumber: inv.number })
  })

  it("webhook rejoué : toujours un seul reçu, compteur inchangé", async () => {
    const { reference } = await paidRequest()
    await processPaymentSuccess({ reference })
    await processPaymentSuccess({ reference, transactionId: "T1" })
    expect(await db.select().from(invoice)).toHaveLength(1)
    const [counter] = await db.select().from(invoiceCounter)
    expect(counter.last).toBe(1)
  })

  it("montant incohérent : ni reçu ni numéro consommé", async () => {
    const client = await createUser()
    const type = await createDocumentType(5000)
    const req = await createRequest(client.id, type.id)
    const started = await startRequestPayment({ requestId: req.id, user: client })
    if (!started.success) throw new Error(started.error)
    await expect(processPaymentSuccess({ reference: started.reference, amount: 1 })).rejects.toThrow(/montant/)
    expect(await db.select().from(invoice)).toHaveLength(0)

    await processPaymentSuccess({ reference: started.reference })
    const [inv] = await db.select().from(invoice)
    expect(inv.number).toBe(formatInvoiceNumber(year(), 1))
  })

  it("numérote sans trou ni doublon en concurrence", async () => {
    const client = await createUser()
    const references: string[] = []
    for (let i = 0; i < 8; i++) {
      const type = await createDocumentType(1000 + i)
      const req = await createRequest(client.id, type.id)
      const started = await startRequestPayment({ requestId: req.id, user: client })
      if (!started.success) throw new Error(started.error)
      references.push(started.reference)
    }
    // Chaque paiement est aussi validé deux fois en parallèle (webhook + page de retour).
    await Promise.all([...references, ...references].map((reference) => processPaymentSuccess({ reference })))

    const rows = await db.select({ number: invoice.number }).from(invoice)
    expect(rows).toHaveLength(8)
    expect(rows.map((r) => r.number).sort()).toEqual(
      Array.from({ length: 8 }, (_, i) => formatInvoiceNumber(year(), i + 1))
    )
  })

  it("reçu d'abonnement : ligne d'abonnement et société du client", async () => {
    const client = await createUser()
    const { subscription: sub, company: c } = await createSubscription(client.id)
    await db.update(company).set({ ifu: "1234567890123", address: "Rue 12", city: "Parakou" }).where(eq(company.id, c.id))
    const started = await createFedaPayTransaction({
      userId: client.id,
      userEmail: client.email,
      userName: client.name,
      target: { subscriptionId: sub.id },
      amount: 15000,
      description: "Abonnement",
    })
    if (!started.success) throw new Error(started.error)
    await processPaymentSuccess({ reference: started.reference })

    const [inv] = await db.select().from(invoice)
    expect(inv).toMatchObject({
      subscriptionId: sub.id,
      requestId: null,
      customerCompany: "Test SARL",
      customerIfu: "1234567890123",
      customerAddress: "Rue 12, Parakou",
      total: 15000,
    })
    expect(inv.lines[0]).toMatchObject({ kind: "subscription", label: expect.stringContaining("Pack Confort") })
  })

  it("applique le taux de TVA configuré sur le montant TTC", async () => {
    process.env.INVOICE_VAT_RATE = "18"
    const { invoice: inv } = await paidRequest(11800)
    expect(inv).toMatchObject({ taxRate: 18, subtotal: 10000, taxAmount: 1800, total: 11800 })
  })
})

describe("téléchargement d'un reçu", () => {
  it("le client payeur obtient le PDF, journalisé", async () => {
    const { client, invoice: inv } = await paidRequest()
    session.current = client
    const res = await invoiceRequest(inv.publicId)
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("application/pdf")
    expect(res.headers.get("content-disposition")).toContain(`Recu_${inv.number}.pdf`)
    expect(Buffer.from(await res.arrayBuffer()).subarray(0, 5).toString()).toBe("%PDF-")
    const audits = await db.select().from(auditLog).where(eq(auditLog.action, "INVOICE_ACCESSED"))
    expect(audits).toHaveLength(1)
    expect(audits[0]).toMatchObject({ actorId: client.id, entityType: "invoice", entityId: String(inv.id) })
  })

  it("refuse un autre client (404) et un visiteur (401)", async () => {
    const { invoice: inv } = await paidRequest()
    expect((await invoiceRequest(inv.publicId)).status).toBe(401)
    session.current = await createUser("client", "Intrus")
    expect((await invoiceRequest(inv.publicId)).status).toBe(404)
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "INVOICE_ACCESSED"))).toHaveLength(0)
  })

  it("autorise le personnel ; un identifiant invalide ou inconnu renvoie 404", async () => {
    const { invoice: inv } = await paidRequest()
    session.current = await createUser("agent")
    expect((await invoiceRequest(inv.publicId)).status).toBe(200)
    expect((await invoiceRequest(String(inv.id))).status).toBe(404)
    expect((await invoiceRequest(crypto.randomUUID())).status).toBe(404)
  })

  it("« Mes reçus » ne liste que les reçus du client connecté", async () => {
    const { client, invoice: mine } = await paidRequest()
    await paidRequest()
    session.current = client
    const list = await getMyInvoices()
    expect(list).toHaveLength(1)
    expect(list[0]).toMatchObject({ id: mine.publicId, number: mine.number, total: 5000 })
    expect(list[0]).not.toHaveProperty("lines")
  })
})

describe("tâches planifiées", () => {
  const cron = (url: string) => new Request(url, { headers: { authorization: "Bearer cron_test_secret" } })

  it("la tâche quotidienne émet les reçus manquants une seule fois", async () => {
    const client = await createUser()
    const type = await createDocumentType(5000)
    const req = await createRequest(client.id, type.id, "submitted")
    // Paiement approuvé avant la mise en service des reçus.
    await db.insert(payment).values({ reference: "PAY-OLD", userId: client.id, requestId: req.id, amount: 5000, status: "approved" })

    expect(await (await dailyCron(cron("http://localhost/api/cron/daily"))).json()).toMatchObject({ invoicesIssued: 1 })
    expect(await (await dailyCron(cron("http://localhost/api/cron/daily"))).json()).toMatchObject({ invoicesIssued: 0 })
    const [inv] = await db.select().from(invoice)
    expect(inv).toMatchObject({ paymentReference: "PAY-OLD", requestId: req.id, number: formatInvoiceNumber(year(), 1) })
  })

  it("la conservation supprime le reçu avec le paiement après 10 ans, sauf legalHold", async () => {
    const { invoice: kept } = await paidRequest()
    const { invoice: purged } = await paidRequest()
    const old = new Date(Date.now() - 11 * 365 * 86_400_000)
    await db.update(payment).set({ updatedAt: old })
    await db.update(payment).set({ legalHold: true }).where(eq(payment.id, kept.paymentId))

    const res = await retentionCron(cron("http://localhost/api/cron/data-retention"))
    expect(await res.json()).toMatchObject({ paymentsDeleted: 1 })
    const remaining = await db.select({ id: invoice.id }).from(invoice)
    expect(remaining.map((r) => r.id)).toEqual([kept.id])
    expect(purged.id).not.toBe(kept.id)
  })
})
