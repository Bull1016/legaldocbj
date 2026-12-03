import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it } from "vitest"
import { db } from "@/lib/db"
import { payment, request, requestEvent, subscription } from "@/lib/db/schema"
import {
  createFedaPayTransaction,
  markPaymentFailed,
  processPaymentSuccess,
  startRequestPayment,
} from "@/lib/fedapay"
import { createDocumentType, createRequest, createSubscription, createUser, resetDatabase } from "./helpers"

beforeEach(resetDatabase)

describe("paiement d'une démarche", () => {
  it("crée un paiement unique, le réutilise, puis soumet la demande au paiement", async () => {
    const client = await createUser()
    const type = await createDocumentType(5000)
    const req = await createRequest(client.id, type.id)

    const first = await startRequestPayment({ requestId: req.id, user: client })
    expect(first.success).toBe(true)
    if (!first.success) return
    expect(first.paymentUrl).toContain("simulated=true")

    // Double clic : même paiement, pas de doublon.
    const second = await startRequestPayment({ requestId: req.id, user: client })
    expect(second.success && second.reference).toBe(first.reference)
    expect(await db.select().from(payment)).toHaveLength(1)

    const [pending] = await db.select().from(request).where(eq(request.id, req.id))
    expect(pending.paymentStatus).toBe("pending")
    expect(pending.status).toBe("draft")

    await processPaymentSuccess({ reference: first.reference, transactionId: "T1" })
    const [paid] = await db.select().from(request).where(eq(request.id, req.id))
    expect(paid).toMatchObject({ status: "submitted", paymentStatus: "paid" })
    const events = await db.select().from(requestEvent).where(eq(requestEvent.requestId, req.id))
    expect(events.map((e) => e.message)).toContain("Paiement reçu, demande soumise")

    // Webhook rejoué : idempotent.
    await expect(processPaymentSuccess({ reference: first.reference })).resolves.toMatchObject({
      message: "Paiement déjà validé",
    })
    expect(await db.select().from(requestEvent).where(eq(requestEvent.requestId, req.id))).toHaveLength(1)
  })

  it("refuse un montant différent", async () => {
    const client = await createUser()
    const type = await createDocumentType(5000)
    const req = await createRequest(client.id, type.id)
    const started = await startRequestPayment({ requestId: req.id, user: client })
    if (!started.success) throw new Error(started.error)
    await expect(processPaymentSuccess({ reference: started.reference, amount: 100 })).rejects.toThrow(/montant/)
  })

  it("annule l'ancien paiement si le prix a changé", async () => {
    const client = await createUser()
    const type = await createDocumentType(5000)
    const req = await createRequest(client.id, type.id)
    const old = await startRequestPayment({ requestId: req.id, user: client })
    if (!old.success) throw new Error(old.error)

    const fresh = await createFedaPayTransaction({
      userId: client.id,
      userEmail: client.email,
      userName: client.name,
      target: { requestId: req.id },
      amount: 7000,
      description: "Nouveau prix",
    })
    expect(fresh.success && fresh.reference).not.toBe(old.reference)
    const [oldRow] = await db.select().from(payment).where(eq(payment.reference, old.reference))
    expect(oldRow.status).toBe("canceled")
  })

  it("remet la demande à payer après un refus", async () => {
    const client = await createUser()
    const type = await createDocumentType(5000)
    const req = await createRequest(client.id, type.id)
    const started = await startRequestPayment({ requestId: req.id, user: client })
    if (!started.success) throw new Error(started.error)
    await markPaymentFailed(started.reference, "declined")
    const [row] = await db.select().from(request).where(eq(request.id, req.id))
    expect(row.paymentStatus).toBe("unpaid")
  })
})

describe("paiement d'un abonnement", () => {
  it("active pour 30 jours puis prolonge à partir de l'échéance", async () => {
    const client = await createUser()
    const { subscription: sub } = await createSubscription(client.id)
    const pay = () =>
      createFedaPayTransaction({
        userId: client.id,
        userEmail: client.email,
        userName: client.name,
        target: { subscriptionId: sub.id },
        amount: 15000,
        description: "Abonnement",
      })

    const first = await pay()
    if (!first.success) throw new Error(first.error)
    await processPaymentSuccess({ reference: first.reference })
    const [active] = await db.select().from(subscription).where(eq(subscription.id, sub.id))
    expect(active.status).toBe("active")
    const days = (active.endDate!.getTime() - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(29.9)
    expect(days).toBeLessThanOrEqual(30)

    const renewal = await pay()
    if (!renewal.success) throw new Error(renewal.error)
    await processPaymentSuccess({ reference: renewal.reference })
    const [renewed] = await db.select().from(subscription).where(eq(subscription.id, sub.id))
    expect((renewed.endDate!.getTime() - active.endDate!.getTime()) / 86_400_000).toBeCloseTo(30, 3)
  })
})
