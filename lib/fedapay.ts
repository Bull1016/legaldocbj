import { db } from "@/lib/db"
import { payment, request, subscription, user } from "@/lib/db/schema"
import { createAuditLog } from "@/lib/audit"
import { sendEmail } from "@/lib/email"
import { eq, and, desc, ne, sql } from "drizzle-orm"

const FEDAPAY_TIMEOUT_MS = 15_000
/** Au-delà de ce délai, un paiement `pending` sans transaction FedaPay est considéré comme abandonné. */
const STALE_INITIALIZATION_MS = 15 * 60 * 1000

export function getFedaPayConfig() {
  const environment = process.env.FEDAPAY_ENVIRONMENT
  if (environment !== "sandbox" && environment !== "live") {
    throw new Error('FEDAPAY_ENVIRONMENT doit être défini sur "sandbox" ou "live"')
  }

  const secretKey = process.env.FEDAPAY_SECRET_KEY?.trim()
  if (environment === "live" && !secretKey) {
    throw new Error("FEDAPAY_SECRET_KEY manquant en environnement de production")
  }

  return {
    environment,
    secretKey,
    baseUrl: environment === "live" ? "https://api.fedapay.com/v1" : "https://sandbox-api.fedapay.com/v1",
  }
}

/**
 * Le paiement simulé (`?simulated=true`) n'est autorisé qu'en développement local :
 * environnement sandbox, sans clé FedaPay et hors build de production.
 */
export function isSimulatedPaymentAllowed() {
  const { environment, secretKey } = getFedaPayConfig()
  return environment === "sandbox" && !secretKey && process.env.NODE_ENV !== "production"
}

export async function createFedaPayTransaction({
  userId,
  userEmail,
  userName,
  requestId,
  subscriptionId,
  amount,
  description,
}: {
  userId: string
  userEmail: string
  userName: string
  requestId?: number
  subscriptionId?: number
  amount: number // in XOF
  description: string
}) {
  const { secretKey, baseUrl } = getFedaPayConfig()
  const simulationAllowed = isSimulatedPaymentAllowed()

  // 1. Réserver (ou réutiliser) le paiement local, sous verrou, sans appel HTTP
  //    dans la transaction SQL.
  const reservation = await db.transaction(async (tx) => {
    if (subscriptionId) {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`payment:subscription:${subscriptionId}`}))`)
    }

    const [existingPayment] = subscriptionId
      ? await tx
          .select()
          .from(payment)
          .where(and(eq(payment.subscriptionId, subscriptionId), eq(payment.status, "pending")))
          .orderBy(desc(payment.createdAt))
          .limit(1)
      : []

    if (existingPayment?.paymentUrl) {
      return { kind: "ready" as const, payment: existingPayment }
    }

    if (existingPayment && !existingPayment.transactionId) {
      const age = Date.now() - existingPayment.updatedAt.getTime()
      if (age < STALE_INITIALIZATION_MS) {
        // Une autre requête est peut-être en train de créer la transaction.
        return { kind: "busy" as const }
      }
      // Création interrompue (erreur réseau, 5xx, réponse invalide) : on abandonne
      // ce paiement pour ne pas bloquer l'utilisateur indéfiniment.
      await tx
        .update(payment)
        .set({ status: "canceled", updatedAt: new Date() })
        .where(and(eq(payment.id, existingPayment.id), eq(payment.status, "pending")))
      await createAuditLog({
        actorId: userId,
        actorRole: "system",
        action: "PAYMENT_INITIALIZATION_EXPIRED",
        entityType: "payment",
        entityId: existingPayment.id,
        details: { reference: existingPayment.reference },
      }, tx)
    } else if (existingPayment) {
      // Transaction FedaPay déjà créée mais lien non obtenu : on réessaie le jeton.
      return { kind: "reuse" as const, payment: existingPayment }
    }

    const [created] = await tx
      .insert(payment)
      .values({
        reference: `PAY-${crypto.randomUUID()}`,
        userId,
        requestId: requestId || null,
        subscriptionId: subscriptionId || null,
        amount,
        currency: "XOF",
        provider: "fedapay",
        status: "pending",
      })
      .returning()
    return { kind: "new" as const, payment: created }
  })

  if (reservation.kind === "busy") {
    return {
      success: false as const,
      error: "Un paiement est déjà en cours d'initialisation. Réessayez dans quelques minutes.",
    }
  }

  const pendingPayment = reservation.payment
  const reference = pendingPayment.reference

  if (reservation.kind === "ready" && pendingPayment.paymentUrl) {
    return {
      success: true as const,
      paymentUrl: pendingPayment.paymentUrl,
      reference,
      paymentId: pendingPayment.id,
    }
  }

  async function savePaymentUrl(paymentUrl: string) {
    await db
      .update(payment)
      .set({ paymentUrl, updatedAt: new Date() })
      .where(eq(payment.id, pendingPayment.id))
    return {
      success: true as const,
      paymentUrl,
      reference,
      paymentId: pendingPayment.id,
    }
  }

  async function markCreationFailed(error: string) {
    await db.transaction(async (tx) => {
      await tx
        .update(payment)
        .set({ status: "declined", updatedAt: new Date() })
        .where(eq(payment.id, pendingPayment.id))
      if (subscriptionId) {
        await tx
          .update(subscription)
          .set({ status: "canceled" })
          .where(eq(subscription.id, subscriptionId))
      }
    })
    return { success: false as const, error }
  }

  // 2. Appels FedaPay, hors transaction, avec délai d'expiration.
  if (secretKey) {
    let transactionId = pendingPayment.transactionId
    try {
      if (!transactionId) {
        const response = await fetch(`${baseUrl}/transactions`, {
          method: "POST",
          signal: AbortSignal.timeout(FEDAPAY_TIMEOUT_MS),
          headers: {
            "Authorization": `Bearer ${secretKey}`,
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            description,
            amount,
            currency: { iso: "XOF" },
            merchant_reference: reference,
            callback_url: `${process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"}/api/webhooks/fedapay`,
            customer: {
              email: userEmail,
              firstname: userName.split(" ")[0] || userName,
              lastname: userName.split(" ")[1] || "Client",
            },
            custom_metadata: {
              paymentReference: reference,
              requestId,
              subscriptionId,
            },
          }),
        })

        if (!response.ok) {
          if (response.status >= 500) {
            // Issue incertaine : le paiement reste `pending` et expirera tout seul.
            return { success: false as const, error: "FedaPay est temporairement indisponible" }
          }
          return markCreationFailed("Échec de la création de la transaction FedaPay")
        }

        const data = await response.json()
        const fedapayTx = data.v1?.transaction || data.transaction
        if (!fedapayTx?.id) {
          return { success: false as const, error: "Réponse de création FedaPay invalide" }
        }
        transactionId = String(fedapayTx.id)
        await db
          .update(payment)
          .set({ transactionId, updatedAt: new Date() })
          .where(eq(payment.id, pendingPayment.id))
      }

      const tokenResponse = await fetch(`${baseUrl}/transactions/${transactionId}/token`, {
        method: "POST",
        signal: AbortSignal.timeout(FEDAPAY_TIMEOUT_MS),
        headers: {
          "Authorization": `Bearer ${secretKey}`,
          "Content-Type": "application/json",
        },
      })
      if (tokenResponse.ok) {
        const tokenData = await tokenResponse.json()
        const paymentUrl = tokenData.url || tokenData.token
        if (paymentUrl) return savePaymentUrl(paymentUrl)
      }

      return {
        success: false as const,
        error: "Transaction FedaPay créée, mais lien de paiement indisponible",
      }
    } catch (err) {
      console.error("FedaPay API error:", err)
      const timedOut = err instanceof DOMException && err.name === "TimeoutError"
      return {
        success: false as const,
        error: timedOut ? "FedaPay ne répond pas, réessayez dans quelques minutes" : "Erreur réseau FedaPay",
      }
    }
  }

  // Simulation locale uniquement (voir isSimulatedPaymentAllowed).
  if (simulationAllowed) {
    return savePaymentUrl(`/dashboard/paiement/${reference}?simulated=true`)
  }

  return markCreationFailed("Configuration FedaPay invalide")
}

export async function processPaymentSuccess({
  reference,
  transactionId,
  mode,
  amount,
}: {
  reference: string
  transactionId?: string
  mode?: string
  amount?: number
}) {
  // Toutes les écritures dans une transaction ; l'e-mail part après le commit.
  const outcome = await db.transaction(async (tx) => {
    const [existingPayment] = await tx.select().from(payment).where(eq(payment.reference, reference)).for("update")
    if (!existingPayment) {
      throw new Error("Paiement non trouvé")
    }

    if (amount !== undefined && amount !== existingPayment.amount) {
      throw new Error("Le montant du paiement ne correspond pas")
    }

    async function activateSubscription() {
      if (existingPayment.subscriptionId) {
        await tx
          .update(subscription)
          .set({ status: "active", startDate: new Date() })
          .where(and(eq(subscription.id, existingPayment.subscriptionId), ne(subscription.status, "active")))
      }
    }

    if (existingPayment.status === "approved") {
      await activateSubscription()
      return { alreadyApproved: true as const, payment: existingPayment }
    }

    await tx
      .update(payment)
      .set({
        status: "approved",
        transactionId: transactionId || existingPayment.transactionId,
        mode: mode || "Mobile Money / Carte",
        updatedAt: new Date(),
      })
      .where(eq(payment.id, existingPayment.id))

    if (existingPayment.requestId) {
      await tx
        .update(request)
        .set({ paymentStatus: "paid", updatedAt: new Date() })
        .where(eq(request.id, existingPayment.requestId))
    }

    await activateSubscription()

    await createAuditLog(
      {
        actorId: existingPayment.userId,
        actorRole: "client",
        action: "PAYMENT_APPROVED",
        entityType: "payment",
        entityId: existingPayment.id,
        details: { reference, amount: existingPayment.amount, previousStatus: existingPayment.status },
      },
      tx
    )

    return { alreadyApproved: false as const, payment: existingPayment }
  })

  if (outcome.alreadyApproved) {
    return { success: true, message: "Paiement déjà validé" }
  }

  const [userRecord] = await db.select({ email: user.email }).from(user).where(eq(user.id, outcome.payment.userId))
  if (userRecord?.email) {
    await sendEmail({
      to: userRecord.email,
      subject: `Confirmation de votre paiement - Ref: ${reference}`,
      html: `<p>Votre paiement de <strong>${outcome.payment.amount.toLocaleString("fr-FR")} XOF</strong> a bien été reçu et validé par LegalDoc BJ.</p><p>Merci de votre confiance !</p>`,
    })
  }

  return { success: true, message: "Paiement validé avec succès" }
}
