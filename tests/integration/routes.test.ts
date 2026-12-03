import { createHmac } from "node:crypto"
import { eq, sql } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"
import { POST as webhook } from "@/app/api/webhooks/fedapay/route"
import { GET as dailyCron } from "@/app/api/cron/daily/route"
import { db } from "@/lib/db"
import { payment, request, subscription } from "@/lib/db/schema"
import { startRequestPayment } from "@/lib/fedapay"
import { createDocumentType, createRequest, createSubscription, createUser, resetDatabase } from "./helpers"

beforeEach(resetDatabase)

function signedRequest(body: object, secret = "wh_test_secret") {
  const raw = JSON.stringify(body)
  const t = Math.floor(Date.now() / 1000)
  const s = createHmac("sha256", secret).update(`${t}.${raw}`).digest("hex")
  return new Request("http://localhost/api/webhooks/fedapay", {
    method: "POST",
    headers: { "x-fedapay-signature": `t=${t},s=${s}` },
    body: raw,
  })
}

async function pendingRequestPayment(price = 5000) {
  const client = await createUser()
  const type = await createDocumentType(price)
  const req = await createRequest(client.id, type.id)
  const started = await startRequestPayment({ requestId: req.id, user: client })
  if (!started.success) throw new Error(started.error)
  return { req, reference: started.reference }
}

describe("webhook FedaPay", () => {
  it("valide le paiement sur un événement signé", async () => {
    const { req, reference } = await pendingRequestPayment()
    const res = await webhook(
      signedRequest({
        name: "transaction.approved",
        entity: { id: 99, status: "approved", amount: 5000, currency: { iso: "XOF" }, custom_metadata: { paymentReference: reference } },
      })
    )
    expect(res.status).toBe(200)
    const [row] = await db.select().from(request).where(eq(request.id, req.id))
    expect(row.paymentStatus).toBe("paid")
  })

  it("refuse une signature invalide", async () => {
    const { reference } = await pendingRequestPayment()
    const res = await webhook(
      signedRequest(
        { name: "transaction.approved", entity: { amount: 5000, custom_metadata: { paymentReference: reference } } },
        "mauvais_secret"
      )
    )
    expect(res.status).toBe(401)
    const [row] = await db.select().from(payment).where(eq(payment.reference, reference))
    expect(row.status).toBe("pending")
  })

  it("refuse un montant incohérent", async () => {
    const { reference } = await pendingRequestPayment()
    const res = await webhook(
      signedRequest({
        name: "transaction.approved",
        entity: { status: "approved", amount: 1, currency: { iso: "XOF" }, custom_metadata: { paymentReference: reference } },
      })
    )
    expect(res.status).toBe(400)
  })

  it("enregistre un refus", async () => {
    const { req, reference } = await pendingRequestPayment()
    const res = await webhook(
      signedRequest({ name: "transaction.declined", entity: { status: "declined", merchant_reference: reference } })
    )
    expect(res.status).toBe(200)
    const [row] = await db.select().from(request).where(eq(request.id, req.id))
    expect(row.paymentStatus).toBe("unpaid")
  })
})

describe("tâche quotidienne", () => {
  const cronRequest = (secret = "cron_test_secret") =>
    new Request("http://localhost/api/cron/daily", { headers: { authorization: `Bearer ${secret}` } })

  it("exige le secret", async () => {
    expect((await dailyCron(cronRequest("faux"))).status).toBe(401)
  })

  it("envoie un rappel unique puis fait expirer l'abonnement", async () => {
    const client = await createUser()
    const { subscription: sub } = await createSubscription(client.id, "active")
    await db
      .update(subscription)
      .set({ endDate: new Date(Date.now() + 3 * 86_400_000) })
      .where(eq(subscription.id, sub.id))

    expect(await (await dailyCron(cronRequest())).json()).toMatchObject({ subscriptionReminders: 1 })
    expect(await (await dailyCron(cronRequest())).json()).toMatchObject({ subscriptionReminders: 0 })

    await db.update(subscription).set({ endDate: new Date(Date.now() - 60_000) }).where(eq(subscription.id, sub.id))
    expect(await (await dailyCron(cronRequest())).json()).toMatchObject({ subscriptionsExpired: 1 })
    const [row] = await db.select().from(subscription).where(eq(subscription.id, sub.id))
    expect(row.status).toBe("expired")
  })

  it("passe en canceled un abonnement résilié arrivé à échéance", async () => {
    const client = await createUser()
    const { subscription: sub } = await createSubscription(client.id, "active")
    await db
      .update(subscription)
      .set({ endDate: new Date(Date.now() - 60_000), canceledAt: new Date() })
      .where(eq(subscription.id, sub.id))
    await dailyCron(cronRequest())
    const [row] = await db.select().from(subscription).where(eq(subscription.id, sub.id))
    expect(row.status).toBe("canceled")
  })

  it("respecte les contraintes de la base", async () => {
    await expect(db.execute(sql`update "user" set role = 'superadmin'`)).resolves.toBeDefined() // aucune ligne
    const client = await createUser()
    await expect(db.execute(sql`update "user" set role = 'superadmin' where id = ${client.id}`)).rejects.toThrow()
  })
})
