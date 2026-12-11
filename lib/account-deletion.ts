import "server-only"

import { createHash, randomBytes } from "node:crypto"
import { del } from "@vercel/blob"
import { and, eq, inArray } from "drizzle-orm"
import { db } from "@/lib/db"
import {
  account,
  accountDeletionRequest,
  auditLog,
  company,
  emailPreference,
  legalAdvice,
  request,
  requestAct,
  requestDeliverable,
  requestEvent,
  requestMessage,
  requestMessageNotification,
  requestValue,
  session,
  twoFactor,
  user,
  verification,
} from "@/lib/db/schema"
import { ActionError } from "@/lib/action-error"
import { logger } from "@/lib/logger"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]
type Executor = Pick<typeof db, "select">

export const ANONYMIZED_NAME = "Compte anonymisé"
export const ACCOUNT_DELETION_TOKEN_TTL_MS = 60 * 60 * 1000

/** Demandes en cours de traitement : le compte ne peut pas être supprimé tant qu'il en reste. */
export const DELETION_BLOCKING_STATUSES = ["awaiting_documents", "submitted", "in_review", "need_info"] as const

/**
 * Anonymisation de l'identité d'un compte (connexions, 2FA, e-mail, nom) : partagée par la
 * tâche de conservation (comptes inactifs depuis 3 ans) et la suppression à la demande.
 */
export async function anonymizeUser(tx: Tx, target: { id: string; email: string }) {
  await tx.delete(account).where(eq(account.userId, target.id))
  await tx.delete(session).where(eq(session.userId, target.id))
  await tx.delete(twoFactor).where(eq(twoFactor.userId, target.id))
  await tx.delete(verification).where(eq(verification.identifier, target.email))
  await tx
    .update(user)
    .set({
      name: ANONYMIZED_NAME,
      email: `anonymized-${crypto.randomUUID()}@invalid.local`,
      emailVerified: false,
      image: null,
      role: "client",
      twoFactorEnabled: false,
      twoFactorSecret: null,
      updatedAt: new Date(),
    })
    .where(eq(user.id, target.id))
}

/** Motif qui empêche la suppression du compte, ou null. */
export async function findDeletionBlocker(userId: string, executor: Executor = db): Promise<string | null> {
  const [me] = await executor.select({ role: user.role }).from(user).where(eq(user.id, userId)).limit(1)
  if (!me) return "Compte introuvable"
  if (me.role !== "client") {
    return "Un compte du personnel ne peut pas être supprimé depuis cet écran : adressez-vous à un administrateur."
  }
  const [busy] = await executor
    .select({ reference: request.reference })
    .from(request)
    .where(and(eq(request.userId, userId), inArray(request.status, [...DELETION_BLOCKING_STATUSES])))
    .limit(1)
  if (busy) {
    return `Votre demande ${busy.reference} est en cours de traitement. Attendez sa clôture ou contactez-nous pour l'annuler avant de supprimer votre compte.`
  }
  return null
}

export function hashDeletionToken(token: string) {
  return createHash("sha256").update(token).digest("hex")
}

/** Nouveau jeton de confirmation (renvoyé une seule fois, seule l'empreinte est stockée). */
export async function createDeletionToken(userId: string, now = new Date()) {
  const token = randomBytes(32).toString("base64url")
  const values = { tokenHash: hashDeletionToken(token), expiresAt: new Date(now.getTime() + ACCOUNT_DELETION_TOKEN_TTL_MS), createdAt: now }
  await db
    .insert(accountDeletionRequest)
    .values({ userId, ...values })
    .onConflictDoUpdate({ target: accountDeletionRequest.userId, set: values })
  return token
}

export type AccountErasure = {
  userId: string
  formerEmail: string
  formerName: string
  requestsErased: number
  requestsOnHold: number
  filesDeleted: number
}

/**
 * Suppression d'un compte à la demande (lot H, APDP) : jeton consommé, contenu personnel
 * effacé (réponses et pièces, documents finaux, messages, actes, questions, entreprises et
 * abonnements, préférences), identité anonymisée comme par la tâche de conservation.
 * Conservés : demandes sous `legalHold` (intactes), paiements et reçus (pièces comptables,
 * 10 ans) avec la référence et les montants des demandes. Les blobs sont supprimés après le
 * commit. Lève une `ActionError` (message pour le client) si la suppression est impossible.
 */
export async function eraseAccountWithToken(token: string, now = new Date()): Promise<AccountErasure> {
  const tokenHash = hashDeletionToken(token)
  const { erasure, fileUrls } = await db.transaction(async (tx) => {
    const [pending] = await tx
      .select()
      .from(accountDeletionRequest)
      .where(eq(accountDeletionRequest.tokenHash, tokenHash))
      .limit(1)
      .for("update")
    if (!pending || pending.expiresAt <= now) {
      throw new ActionError("Ce lien de suppression n'est plus valable. Recommencez depuis votre espace.")
    }
    const userId = pending.userId
    const [target] = await tx.select().from(user).where(eq(user.id, userId)).limit(1).for("update")
    if (!target) throw new ActionError("Compte introuvable")
    const blocker = await findDeletionBlocker(userId, tx)
    if (blocker) throw new ActionError(blocker)

    await tx.delete(accountDeletionRequest).where(eq(accountDeletionRequest.userId, userId))

    const requests = await tx
      .select({ id: request.id, legalHold: request.legalHold })
      .from(request)
      .where(eq(request.userId, userId))
      .for("update")
    const erasable = requests.filter((r) => !r.legalHold).map((r) => r.id)

    const fileUrls: string[] = []
    if (erasable.length > 0) {
      const values = await tx
        .delete(requestValue)
        .where(inArray(requestValue.requestId, erasable))
        .returning({ fileUrl: requestValue.fileUrl })
      const deliverables = await tx
        .delete(requestDeliverable)
        .where(inArray(requestDeliverable.requestId, erasable))
        .returning({ fileUrl: requestDeliverable.fileUrl })
      fileUrls.push(...values.flatMap((v) => (v.fileUrl ? [v.fileUrl] : [])), ...deliverables.map((d) => d.fileUrl))
      await tx.delete(requestMessage).where(inArray(requestMessage.requestId, erasable))
      await tx.delete(requestAct).where(inArray(requestAct.requestId, erasable))
      await tx
        .update(request)
        .set({ notes: null, companyId: null, lastStepId: null, updatedAt: now })
        .where(inArray(request.id, erasable))
    }

    await tx.delete(legalAdvice).where(eq(legalAdvice.userId, userId))
    await tx.delete(requestMessageNotification).where(eq(requestMessageNotification.recipientId, userId))
    await tx.delete(emailPreference).where(eq(emailPreference.userId, userId))
    // Entreprises : obligations et abonnements supprimés en cascade (les reçus gardent leur copie).
    await tx.delete(company).where(eq(company.userId, userId))
    // Nom du client dans l'historique des demandes et le journal : remplacé.
    await tx.update(requestEvent).set({ actorName: ANONYMIZED_NAME }).where(eq(requestEvent.actorId, userId))
    await tx.update(auditLog).set({ actorName: ANONYMIZED_NAME }).where(eq(auditLog.actorId, userId))

    await anonymizeUser(tx, { id: userId, email: target.email })

    await tx.insert(auditLog).values({
      actorId: userId,
      actorName: ANONYMIZED_NAME,
      actorRole: "client",
      action: "ACCOUNT_DELETED",
      entityType: "user",
      entityId: userId,
      details: JSON.stringify({
        requestsErased: erasable.length,
        requestsOnHold: requests.length - erasable.length,
        files: fileUrls.length,
      }),
    })

    return {
      fileUrls,
      erasure: {
        userId,
        formerEmail: target.email,
        formerName: target.name,
        requestsErased: erasable.length,
        requestsOnHold: requests.length - erasable.length,
        filesDeleted: fileUrls.length,
      },
    }
  })

  if (fileUrls.length > 0) {
    await del(fileUrls).catch((error) =>
      logger.error("Suppression des fichiers d'un compte supprimé impossible", { userId: erasure.userId, count: fileUrls.length, error })
    )
  }
  return erasure
}
