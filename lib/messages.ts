import "server-only"

import { and, asc, count, desc, eq, isNull, max, ne, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { documentType, request, requestMessage, requestMessageNotification, user } from "@/lib/db/schema"
import { logger } from "@/lib/logger"
import { notifyNewRequestMessage } from "@/lib/notifications"
import { isStaff } from "@/lib/roles"
import { staffRequestScope, type StaffViewer } from "@/lib/request-access"

// Messagerie client ↔ personnel sur une demande (A3). Les actions sont dans
// app/actions/messages.ts ; ce module regroupe lectures et e-mails regroupés.

/** Un e-mail « nouveau message » au plus toutes les 30 minutes par demande et destinataire. */
export const MESSAGE_EMAIL_INTERVAL_MS = 30 * 60 * 1000

/** Statuts où l'on ne peut pas écrire : un brouillon n'a pas encore été transmis au personnel. */
export function canMessageOnStatus(status: string) {
  return status !== "draft"
}

export type ThreadMessage = {
  id: string
  body: string
  fromStaff: boolean
  authorName: string
  createdAt: Date
  /** Lu par l'autre partie (personnel pour un message du client, et inversement). */
  readByOtherSide: boolean
}

/** Fil d'une demande, du plus ancien au plus récent. L'appelant a déjà vérifié l'accès. */
export async function listRequestMessages(requestId: number): Promise<ThreadMessage[]> {
  const rows = await db
    .select({
      id: requestMessage.publicId,
      body: requestMessage.body,
      authorRole: requestMessage.authorRole,
      authorName: user.name,
      createdAt: requestMessage.createdAt,
      readByClientAt: requestMessage.readByClientAt,
      readByStaffAt: requestMessage.readByStaffAt,
    })
    .from(requestMessage)
    .leftJoin(user, eq(user.id, requestMessage.authorId))
    .where(eq(requestMessage.requestId, requestId))
    .orderBy(asc(requestMessage.createdAt), asc(requestMessage.id))

  return rows.map((row) => {
    const fromStaff = row.authorRole !== "client"
    return {
      id: row.id,
      body: row.body,
      fromStaff,
      authorName: row.authorName ?? (fromStaff ? "LegalDoc BJ" : "Utilisateur supprimé"),
      createdAt: row.createdAt,
      readByOtherSide: Boolean(fromStaff ? row.readByClientAt : row.readByStaffAt),
    }
  })
}

/** Messages du personnel non lus par un client, toutes demandes confondues (navigation). */
export async function countUnreadMessagesForClient(userId: string) {
  const [row] = await db
    .select({ value: count() })
    .from(requestMessage)
    .innerJoin(request, eq(request.id, requestMessage.requestId))
    .where(
      and(
        eq(request.userId, userId),
        ne(requestMessage.authorRole, "client"),
        isNull(requestMessage.readByClientAt)
      )
    )
  return row?.value ?? 0
}

/** Messages de clients non lus par le personnel (navigation du back-office), demandes visibles seulement (D9). */
export async function countUnreadMessagesForStaff(viewer: StaffViewer) {
  const [row] = await db
    .select({ value: count() })
    .from(requestMessage)
    .innerJoin(request, eq(request.id, requestMessage.requestId))
    .where(and(eq(requestMessage.authorRole, "client"), isNull(requestMessage.readByStaffAt), staffRequestScope(viewer)))
  return row?.value ?? 0
}

export type Conversation = {
  /** publicId de la demande. */
  id: string
  reference: string
  documentTypeName: string
  status: string
  clientName: string | null
  lastMessageAt: Date
  messageCount: number
  unread: number
}

/**
 * Demandes ayant au moins un message, la plus récemment active d'abord.
 * `clientId` restreint aux demandes d'un client ; `staff` : les demandes visibles par ce
 * membre du personnel (toutes pour un admin, assignées + non assignées pour un agent, D9).
 */
export async function listConversations(viewer: { clientId: string } | { staff: StaffViewer }): Promise<Conversation[]> {
  const forClient = "clientId" in viewer
  const unreadCondition = forClient
    ? sql`${requestMessage.authorRole} <> 'client' and ${requestMessage.readByClientAt} is null`
    : sql`${requestMessage.authorRole} = 'client' and ${requestMessage.readByStaffAt} is null`

  const lastMessageAt = max(requestMessage.createdAt)
  const rows = await db
    .select({
      id: request.publicId,
      reference: request.reference,
      documentTypeName: documentType.name,
      status: request.status,
      clientName: user.name,
      lastMessageAt,
      messageCount: count(requestMessage.id),
      unread: sql<number>`count(*) filter (where ${unreadCondition})`.mapWith(Number),
    })
    .from(requestMessage)
    .innerJoin(request, eq(request.id, requestMessage.requestId))
    .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
    .leftJoin(user, eq(user.id, request.userId))
    .where(forClient ? eq(request.userId, viewer.clientId) : staffRequestScope(viewer.staff))
    .groupBy(request.id, documentType.name, user.name)
    .orderBy(desc(lastMessageAt))
    .limit(200)

  return rows.map((row) => ({ ...row, lastMessageAt: row.lastMessageAt ?? new Date(0) }))
}

/**
 * Réserve l'envoi d'un e-mail pour (demande, destinataire) : vrai si aucun e-mail n'est
 * parti depuis 30 minutes. Atomique (INSERT … ON CONFLICT … WHERE), sûr en concurrence.
 */
export async function claimMessageEmailSlot(requestId: number, recipientId: string, now = new Date()) {
  const claimed = await db
    .insert(requestMessageNotification)
    .values({ requestId, recipientId, lastSentAt: now })
    .onConflictDoUpdate({
      target: [requestMessageNotification.requestId, requestMessageNotification.recipientId],
      set: { lastSentAt: now },
      // Comparaison entièrement en SQL : un Date passé en paramètre brut serait envoyé avec
      // le décalage horaire local puis relu comme un timestamp sans fuseau.
      setWhere: sql`${requestMessageNotification.lastSentAt} <= excluded."lastSentAt" - make_interval(secs => ${
        MESSAGE_EMAIL_INTERVAL_MS / 1000
      })`,
    })
    .returning({ requestId: requestMessageNotification.requestId })
  return claimed.length > 0
}

/**
 * Prévient l'autre partie d'un nouveau message, au plus une fois toutes les 30 minutes
 * par demande et destinataire (les messages suivants sont regroupés dans le compteur de
 * non-lus). Message du personnel → le client ; message du client → l'agent assigné
 * (aucun e-mail si la demande n'est pas assignée : elle apparaît dans « Messages » du
 * back-office). À appeler APRÈS la transaction ; n'échoue jamais.
 */
export async function notifyMessageRecipient(input: { requestId: number; fromStaff: boolean }) {
  try {
    const [req] = await db
      .select({
        publicId: request.publicId,
        reference: request.reference,
        userId: request.userId,
        assignedTo: request.assignedTo,
        documentTypeName: documentType.name,
      })
      .from(request)
      .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
      .where(eq(request.id, input.requestId))
      .limit(1)
    if (!req) return

    const recipientId = input.fromStaff ? req.userId : req.assignedTo
    if (!recipientId) return

    const [recipient] = await db
      .select({ id: user.id, email: user.email, name: user.name, role: user.role })
      .from(user)
      .where(eq(user.id, recipientId))
      .limit(1)
    if (!recipient || recipient.email.endsWith("@invalid.local")) return
    // L'agent assigné a pu perdre son rôle depuis : on ne lui envoie plus rien.
    if (!input.fromStaff && !isStaff(recipient.role)) return

    if (!(await claimMessageEmailSlot(input.requestId, recipient.id))) return

    const unreadCondition = input.fromStaff
      ? and(ne(requestMessage.authorRole, "client"), isNull(requestMessage.readByClientAt))
      : and(eq(requestMessage.authorRole, "client"), isNull(requestMessage.readByStaffAt))
    const [unread] = await db
      .select({ value: count() })
      .from(requestMessage)
      .where(and(eq(requestMessage.requestId, input.requestId), unreadCondition))

    await notifyNewRequestMessage({
      to: recipient.email,
      name: recipient.name,
      reference: req.reference,
      documentTypeName: req.documentTypeName,
      unreadCount: Math.max(1, unread?.value ?? 1),
      path: input.fromStaff ? `/dashboard/demandes/${req.publicId}` : `/admin/demandes/${req.publicId}`,
    })
  } catch (error) {
    logger.error("Notification de nouveau message impossible", { requestId: input.requestId, error })
  }
}
