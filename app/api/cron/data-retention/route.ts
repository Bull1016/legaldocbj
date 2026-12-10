import { del } from "@vercel/blob"
import {
  and,
  eq,
  gte,
  inArray,
  isNull,
  lte,
  notLike,
} from "drizzle-orm"
import { NextResponse } from "next/server"
import { alertOps } from "@/lib/alerts"
import { logger } from "@/lib/logger"
import { createAuditLog } from "@/lib/audit"
import { db } from "@/lib/db"
import {
  account,
  payment,
  request,
  requestAct,
  requestDeliverable,
  requestMessage,
  requestValue,
  session,
  twoFactor,
  user,
  verification,
} from "@/lib/db/schema"

const BATCH_SIZE = 500

function yearsAgo(years: number) {
  const date = new Date()
  date.setUTCFullYear(date.getUTCFullYear() - years)
  return date
}

async function run(incomingRequest: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET non configuré" }, { status: 503 })
  }
  if (incomingRequest.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 })
  }

  const documentCutoff = yearsAgo(5)
  const accountCutoff = yearsAgo(3)
  const paymentCutoff = yearsAgo(10)

  const expiredValues = await db
    .select({ id: requestValue.id, fileUrl: requestValue.fileUrl })
    .from(requestValue)
    .innerJoin(request, eq(request.id, requestValue.requestId))
    .where(and(
      lte(request.updatedAt, documentCutoff),
      inArray(request.status, ["completed", "rejected"]),
      eq(request.legalHold, false)
    ))
    .limit(BATCH_SIZE)

  const removableValueIds: number[] = []
  for (const value of expiredValues) {
    try {
      if (value.fileUrl) await del(value.fileUrl)
      removableValueIds.push(value.id)
    } catch (error) {
      logger.error("Suppression d'une pièce arrivée à échéance impossible", { requestValueId: value.id, error })
    }
  }
  if (removableValueIds.length > 0) {
    await db.delete(requestValue).where(inArray(requestValue.id, removableValueIds))
  }

  // Documents finaux (livrables), archivés compris : même règle que les pièces du client.
  const expiredDeliverables = await db
    .select({ id: requestDeliverable.id, fileUrl: requestDeliverable.fileUrl })
    .from(requestDeliverable)
    .innerJoin(request, eq(request.id, requestDeliverable.requestId))
    .where(and(
      lte(request.updatedAt, documentCutoff),
      inArray(request.status, ["completed", "rejected"]),
      eq(request.legalHold, false)
    ))
    .limit(BATCH_SIZE)

  const removableDeliverableIds: number[] = []
  for (const deliverable of expiredDeliverables) {
    try {
      await del(deliverable.fileUrl)
      removableDeliverableIds.push(deliverable.id)
    } catch (error) {
      logger.error("Suppression d'un document final arrivé à échéance impossible", { requestDeliverableId: deliverable.id, error })
    }
  }
  if (removableDeliverableIds.length > 0) {
    await db.delete(requestDeliverable).where(inArray(requestDeliverable.id, removableDeliverableIds))
  }

  // Messages des demandes clôturées depuis 5 ans : même règle que les pièces (pas de blob en V1).
  const expiredMessageRequests = db
    .select({ id: request.id })
    .from(request)
    .where(and(
      lte(request.updatedAt, documentCutoff),
      inArray(request.status, ["completed", "rejected"]),
      eq(request.legalHold, false)
    ))
  const deletedMessages = await db
    .delete(requestMessage)
    .where(inArray(requestMessage.requestId, expiredMessageRequests))
    .returning({ id: requestMessage.id })

  // Actes générés (lot E1, texte en base, sans blob) : même règle. Les actes publiés
  // existent aussi comme documents finaux, purgés ci-dessus.
  const deletedActs = await db
    .delete(requestAct)
    .where(inArray(requestAct.requestId, expiredMessageRequests))
    .returning({ id: requestAct.id })

  const inactiveUsers = await db
    .selectDistinct({ id: user.id, email: user.email })
    .from(user)
    .leftJoin(
      session,
      and(eq(session.userId, user.id), gte(session.updatedAt, accountCutoff))
    )
    .where(and(
      lte(user.updatedAt, accountCutoff),
      isNull(session.id),
      notLike(user.email, "anonymized-%@invalid.local")
    ))
    .limit(BATCH_SIZE)

  for (const inactiveUser of inactiveUsers) {
    await db.transaction(async (tx) => {
      await tx.delete(account).where(eq(account.userId, inactiveUser.id))
      await tx.delete(session).where(eq(session.userId, inactiveUser.id))
      await tx.delete(twoFactor).where(eq(twoFactor.userId, inactiveUser.id))
      await tx.delete(verification).where(eq(verification.identifier, inactiveUser.email))
      await tx
        .update(user)
        .set({
          name: "Compte anonymisé",
          email: `anonymized-${crypto.randomUUID()}@invalid.local`,
          image: null,
          role: "client",
          twoFactorEnabled: false,
          twoFactorSecret: null,
          updatedAt: new Date(),
        })
        .where(eq(user.id, inactiveUser.id))
    })
  }

  const expiredPayments = await db
    .select({ id: payment.id })
    .from(payment)
    .where(and(lte(payment.updatedAt, paymentCutoff), eq(payment.legalHold, false)))
    .limit(BATCH_SIZE)

  if (expiredPayments.length > 0) {
    await db.delete(payment).where(inArray(payment.id, expiredPayments.map(({ id }) => id)))
  }

  await createAuditLog({
    actorId: "system:data-retention",
    actorName: "Tâche de conservation",
    actorRole: "system",
    action: "DATA_RETENTION_COMPLETED",
    entityType: "retention_job",
    details: {
      requestValuesDeleted: removableValueIds.length,
      deliverablesDeleted: removableDeliverableIds.length,
      messagesDeleted: deletedMessages.length,
      actsDeleted: deletedActs.length,
      accountsAnonymized: inactiveUsers.length,
      paymentsDeleted: expiredPayments.length,
    },
  })

  return NextResponse.json({
    requestValuesDeleted: removableValueIds.length,
    deliverablesDeleted: removableDeliverableIds.length,
    messagesDeleted: deletedMessages.length,
    actsDeleted: deletedActs.length,
    accountsAnonymized: inactiveUsers.length,
    paymentsDeleted: expiredPayments.length,
  })
}

export async function GET(incomingRequest: Request) {
  const started = Date.now()
  try {
    const response = await run(incomingRequest)
    if (response.ok) logger.info("Tâche de conservation des données terminée", { job: "cron-data-retention", durationMs: Date.now() - started })
    return response
  } catch (error) {
    await alertOps("cron-data-retention", "Tâche de conservation des données en échec", { error, durationMs: Date.now() - started })
    return NextResponse.json({ error: "Échec de la tâche" }, { status: 500 })
  }
}
