import "server-only"

import { db } from "@/lib/db"
import { documentType, payment, request, requestEvent, subscription, user } from "@/lib/db/schema"
import { createAuditLog } from "@/lib/audit"
import { issueInvoiceForPayment } from "@/lib/invoices"
import { logger } from "@/lib/logger"
import { notifyPaymentConfirmed } from "@/lib/notifications"
import { statusAfterQuestionnaire } from "@/lib/request-documents"
import { SUBSCRIPTION_PERIOD_DAYS, addDays } from "@/lib/plans"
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

function appUrl(path: string) {
  const base = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000"
  return `${base.replace(/\/$/, "")}${path}`
}

type FedaPayTransaction = {
  id?: number | string
  status?: string
  amount?: number | string
  currency?: { iso?: string }
  custom_metadata?: { paymentReference?: string }
  merchant_reference?: string
  mode?: string
}

/**
 * L'API FedaPay renvoie la ressource sous une clé versionnée (`"v1/transaction"`) ;
 * le SDK officiel retire ce préfixe. On accepte les deux formes.
 */
export function extractFedaPayTransaction(data: unknown): FedaPayTransaction | undefined {
  if (!data || typeof data !== "object") return undefined
  const record = data as Record<string, unknown>
  const candidate = record["v1/transaction"] ?? record.transaction ?? (record.v1 as Record<string, unknown> | undefined)?.transaction
  return candidate && typeof candidate === "object" ? (candidate as FedaPayTransaction) : undefined
}

type PaymentTarget = { requestId: number; subscriptionId?: undefined } | { subscriptionId: number; requestId?: undefined }

export async function createFedaPayTransaction({
  userId,
  userEmail,
  userName,
  target,
  amount,
  description,
}: {
  userId: string
  userEmail: string
  userName: string
  target: PaymentTarget
  amount: number // in XOF
  description: string
}) {
  const { secretKey, baseUrl } = getFedaPayConfig()
  const simulationAllowed = isSimulatedPaymentAllowed()
  const lockKey = target.requestId ? `payment:request:${target.requestId}` : `payment:subscription:${target.subscriptionId}`
  const targetFilter = target.requestId
    ? eq(payment.requestId, target.requestId)
    : eq(payment.subscriptionId, target.subscriptionId!)

  // 1. Réserver (ou réutiliser) le paiement local, sous verrou, sans appel HTTP
  //    dans la transaction SQL.
  const reservation = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${lockKey}))`)

    const [existingPayment] = await tx
      .select()
      .from(payment)
      .where(and(targetFilter, eq(payment.status, "pending")))
      .orderBy(desc(payment.createdAt))
      .limit(1)

    // Le prix a changé depuis : on n'encaisse pas l'ancien montant.
    const priceChanged = existingPayment && existingPayment.amount !== amount

    if (existingPayment?.paymentUrl && !priceChanged) {
      return { kind: "ready" as const, payment: existingPayment }
    }

    if (existingPayment && !existingPayment.transactionId && !priceChanged) {
      const age = Date.now() - existingPayment.updatedAt.getTime()
      if (age < STALE_INITIALIZATION_MS) {
        // Une autre requête est peut-être en train de créer la transaction.
        return { kind: "busy" as const }
      }
    }

    if (existingPayment && (priceChanged || !existingPayment.transactionId)) {
      // Création interrompue ou montant obsolète : on abandonne ce paiement
      // pour ne pas bloquer l'utilisateur indéfiniment.
      await tx
        .update(payment)
        .set({ status: "canceled", updatedAt: new Date() })
        .where(and(eq(payment.id, existingPayment.id), eq(payment.status, "pending")))
      await createAuditLog({
        actorId: userId,
        actorRole: "system",
        action: priceChanged ? "PAYMENT_CANCELED_PRICE_CHANGED" : "PAYMENT_INITIALIZATION_EXPIRED",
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
        requestId: target.requestId ?? null,
        subscriptionId: target.subscriptionId ?? null,
        amount,
        currency: "XOF",
        provider: "fedapay",
        status: "pending",
      })
      .returning()

    if (target.requestId) {
      await tx
        .update(request)
        .set({ paymentStatus: "pending", updatedAt: new Date() })
        .where(and(eq(request.id, target.requestId), ne(request.paymentStatus, "paid")))
    }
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
      if (target.subscriptionId) {
        // Seul un abonnement jamais activé est annulé ; un renouvellement raté
        // laisse l'abonnement en cours intact.
        await tx
          .update(subscription)
          .set({ status: "canceled" })
          .where(and(eq(subscription.id, target.subscriptionId), eq(subscription.status, "pending")))
      }
      if (target.requestId) {
        await tx
          .update(request)
          .set({ paymentStatus: "unpaid", updatedAt: new Date() })
          .where(and(eq(request.id, target.requestId), eq(request.paymentStatus, "pending")))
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
            // Page où FedaPay renvoie le client après paiement (le webhook est
            // configuré séparément dans le tableau de bord FedaPay).
            callback_url: appUrl(`/dashboard/paiement/${reference}`),
            customer: {
              email: userEmail,
              firstname: userName.split(" ")[0] || userName,
              lastname: userName.split(" ").slice(1).join(" ") || "Client",
            },
            custom_metadata: {
              paymentReference: reference,
              requestId: target.requestId,
              subscriptionId: target.subscriptionId,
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

        const fedapayTx = extractFedaPayTransaction(await response.json())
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
      logger.error("Appel à l'API FedaPay en échec", { error: err, reference })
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

/**
 * Au retour du client sur le site, interroge FedaPay pour ne pas dépendre
 * uniquement du webhook (qui peut arriver en retard ou être mal configuré).
 */
export async function syncPaymentWithFedaPay(reference: string) {
  const { secretKey, baseUrl } = getFedaPayConfig()
  if (!secretKey) return

  const [stored] = await db.select().from(payment).where(eq(payment.reference, reference)).limit(1)
  if (!stored || stored.status !== "pending" || !stored.transactionId) return

  try {
    const response = await fetch(`${baseUrl}/transactions/${stored.transactionId}`, {
      signal: AbortSignal.timeout(FEDAPAY_TIMEOUT_MS),
      headers: { Authorization: `Bearer ${secretKey}` },
    })
    if (!response.ok) return
    const tx = extractFedaPayTransaction(await response.json())
    if (!tx) return

    if (tx.status === "approved") {
      if (Number(tx.amount) !== stored.amount || (tx.currency?.iso ?? "XOF") !== stored.currency) {
        logger.error("Montant FedaPay incohérent à la synchronisation", { reference, amount: tx.amount })
        return
      }
      await processPaymentSuccess({ reference, transactionId: String(tx.id), mode: tx.mode })
    } else if (tx.status === "declined" || tx.status === "canceled") {
      await markPaymentFailed(reference, tx.status)
    }
  } catch (error) {
    logger.warn("Synchronisation FedaPay impossible", { reference, error })
  }
}

export async function markPaymentFailed(reference: string, status: "declined" | "canceled") {
  await db.transaction(async (tx) => {
    const [updated] = await tx
      .update(payment)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(payment.reference, reference), eq(payment.status, "pending")))
      .returning()
    if (updated?.requestId) {
      await tx
        .update(request)
        .set({ paymentStatus: "unpaid", updatedAt: new Date() })
        .where(and(eq(request.id, updated.requestId), eq(request.paymentStatus, "pending")))
    }
  })
}

/** Paiement approuvé dont le montant ne correspond pas au total figé de la demande. */
export class PaymentAmountMismatchError extends Error {
  constructor(
    readonly reference: string,
    readonly paidAmount: number,
    readonly expectedAmount: number
  ) {
    super(`Le montant payé (${paidAmount} XOF) ne correspond pas au total de la demande (${expectedAmount} XOF)`)
    this.name = "PaymentAmountMismatchError"
  }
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

    if (existingPayment.status === "approved") {
      return { alreadyApproved: true as const, payment: existingPayment }
    }

    // Lot D : le montant payé doit être le total figé sur la demande. Sinon (ex. lien de
    // paiement d'une ancienne sélection payé après un changement d'option), on ne valide
    // pas : l'erreur remonte au webhook, qui alerte l'exploitation.
    const [req] = existingPayment.requestId
      ? await tx.select().from(request).where(eq(request.id, existingPayment.requestId)).for("update")
      : []
    if (req && req.paymentStatus !== "paid" && existingPayment.amount !== req.totalAmount) {
      throw new PaymentAmountMismatchError(reference, existingPayment.amount, req.totalAmount)
    }

    const now = new Date()
    const [approvedPayment] = await tx
      .update(payment)
      .set({
        status: "approved",
        transactionId: transactionId || existingPayment.transactionId,
        mode: mode || "Mobile Money / Carte",
        updatedAt: now,
      })
      .where(eq(payment.id, existingPayment.id))
      .returning()

    let requestPublicId: string | null = null
    let awaitingDocuments = false
    if (existingPayment.requestId) {
      if (req) {
        requestPublicId = req.publicId
        // Paiement à la soumission : un brouillon payé part chez les agents, ou attend
        // d'abord les pièces justificatives obligatoires (décision D1).
        const nextStatus = req.status === "draft" ? await statusAfterQuestionnaire(tx, req.id, req.documentTypeId) : null
        awaitingDocuments = nextStatus === "awaiting_documents"
        await tx
          .update(request)
          .set({ paymentStatus: "paid", ...(nextStatus ? { status: nextStatus } : {}), updatedAt: now })
          .where(eq(request.id, req.id))
        await tx.insert(requestEvent).values({
          requestId: req.id,
          actorId: existingPayment.userId,
          actorName: null,
          type: nextStatus ?? "paid",
          message: awaitingDocuments
            ? "Paiement reçu, pièces justificatives attendues"
            : nextStatus
              ? "Paiement reçu, demande soumise"
              : "Paiement reçu",
        })
      }
    }

    if (existingPayment.subscriptionId) {
      const [sub] = await tx
        .select()
        .from(subscription)
        .where(eq(subscription.id, existingPayment.subscriptionId))
        .for("update")
      if (sub) {
        // Renouvellement : on prolonge à partir de l'échéance en cours si elle n'est pas passée.
        const base = sub.status === "active" && sub.endDate && sub.endDate > now ? sub.endDate : now
        await tx
          .update(subscription)
          .set({
            status: "active",
            startDate: sub.status === "active" ? sub.startDate : now,
            endDate: addDays(base, SUBSCRIPTION_PERIOD_DAYS),
            canceledAt: null,
            reminderSentAt: null,
          })
          .where(eq(subscription.id, sub.id))
        // Changement d'offre : l'ancien abonnement actif de la société s'arrête.
        await tx
          .update(subscription)
          .set({ status: "canceled", canceledAt: now })
          .where(
            and(eq(subscription.companyId, sub.companyId), eq(subscription.status, "active"), ne(subscription.id, sub.id))
          )
      }
    }

    // Reçu émis dans la même transaction : pas de paiement approuvé sans reçu.
    const issued = await issueInvoiceForPayment(tx, approvedPayment, now)

    await createAuditLog(
      {
        actorId: existingPayment.userId,
        actorRole: "client",
        action: "PAYMENT_APPROVED",
        entityType: "payment",
        entityId: existingPayment.id,
        details: {
          reference,
          amount: existingPayment.amount,
          previousStatus: existingPayment.status,
          invoiceNumber: issued.number,
        },
      },
      tx
    )

    return { alreadyApproved: false as const, payment: existingPayment, requestPublicId, awaitingDocuments }
  })

  if (outcome.alreadyApproved) {
    return { success: true, message: "Paiement déjà validé" }
  }

  const [userRecord] = await db.select({ email: user.email }).from(user).where(eq(user.id, outcome.payment.userId))
  if (userRecord?.email) {
    await notifyPaymentConfirmed({
      to: userRecord.email,
      reference,
      amount: outcome.payment.amount,
      // Lien de l'e-mail : UUID public de la demande, jamais l'id interne.
      path: outcome.requestPublicId
        ? `/dashboard/demandes/${outcome.requestPublicId}${outcome.awaitingDocuments ? "/pieces" : ""}`
        : "/dashboard/abonnement",
      documentsRequired: outcome.awaitingDocuments,
    })
  }

  return { success: true, message: "Paiement validé avec succès" }
}

/** Démarre (ou reprend) le paiement d'une demande payante. */
export async function startRequestPayment(input: {
  requestId: number
  user: { id: string; email: string; name: string }
}) {
  const [row] = await db
    .select({
      id: request.id,
      reference: request.reference,
      totalAmount: request.totalAmount,
      pricing: request.pricing,
      name: documentType.name,
    })
    .from(request)
    .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
    .where(and(eq(request.id, input.requestId), eq(request.userId, input.user.id)))
    .limit(1)
  if (!row) return { success: false as const, error: "Demande introuvable" }
  // Montant = total figé sur la demande (formule + options + frais légaux, lot D), jamais
  // le prix d'appel de la démarche. Un total modifié annule le paiement en attente.
  if (row.totalAmount <= 0) return { success: false as const, error: "Cette demande n'a rien à payer" }

  const offer = row.pricing?.offer.name
  return createFedaPayTransaction({
    userId: input.user.id,
    userEmail: input.user.email,
    userName: input.user.name,
    target: { requestId: row.id },
    amount: row.totalAmount,
    description: `LegalDoc BJ - ${row.name}${offer ? `, formule ${offer}` : ""} (${row.reference})`,
  })
}

