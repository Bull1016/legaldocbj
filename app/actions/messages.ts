"use server"

import { and, count, eq, gte, isNull, ne } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { REQUEST_MESSAGE_MAX_LENGTH, request, requestMessage } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { staffNeedsTwoFactor } from "@/lib/authz"
import { canMessageOnStatus, notifyMessageRecipient } from "@/lib/messages"
import { publicIdSchema } from "@/lib/public-id"
import { isStaff } from "@/lib/roles"
import { canStaffAccessRequest } from "@/lib/request-access"
import { requireUser, type SessionUser } from "@/lib/session"

// Messagerie client ↔ personnel sur une demande (A3).
// Accès : le client propriétaire de la demande, ou le personnel (2FA obligatoire).
// Un client qui vise la demande d'un autre reçoit « Demande introuvable ».

/** Au plus 10 messages par auteur et par demande sur 10 minutes (anti-abus). */
const BURST_LIMIT = 10
const BURST_WINDOW_MS = 10 * 60 * 1000

const sendSchema = z.object({
  requestId: publicIdSchema,
  body: z
    .string()
    .transform((text) =>
      text
        .replace(/\r\n?/g, "\n")
        .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "")
        .trim()
    )
    .pipe(
      z
        .string()
        .min(1, "Écrivez votre message avant de l'envoyer")
        .max(REQUEST_MESSAGE_MAX_LENGTH, `Message trop long (${REQUEST_MESSAGE_MAX_LENGTH} caractères maximum)`)
    ),
})

/** Utilisateur courant et demande, si elle lui est accessible. */
async function requireMessagingAccess(me: SessionUser, requestPublicId: string) {
  const staff = isStaff(me.role)
  if (staff && staffNeedsTwoFactor(me)) {
    throw new ActionError("Activez la vérification en deux étapes pour accéder au back-office")
  }
  const [req] = await db
    .select({ id: request.id, publicId: request.publicId, userId: request.userId, status: request.status, assignedTo: request.assignedTo })
    .from(request)
    .where(eq(request.publicId, requestPublicId))
    .limit(1)
  // Personnel : demande assignée ou non assignée seulement pour un agent (D9).
  if (!req || (staff ? !canStaffAccessRequest(me, req) : req.userId !== me.id)) throw new ActionError("Demande introuvable")
  return { me, staff, req }
}

export async function sendRequestMessageAction(input: {
  requestId: string
  body: string
}): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const me = await requireUser()
    const data = sendSchema.parse(input)
    const { staff, req } = await requireMessagingAccess(me, data.requestId)
    if (!canMessageOnStatus(req.status)) {
      throw new ActionError(
        staff
          ? "Cette demande est encore un brouillon du client : la messagerie s'ouvre à la soumission"
          : "Soumettez votre demande pour pouvoir écrire à nos agents"
      )
    }

    const [recent] = await db
      .select({ value: count() })
      .from(requestMessage)
      .where(
        and(
          eq(requestMessage.requestId, req.id),
          eq(requestMessage.authorId, me.id),
          gte(requestMessage.createdAt, new Date(Date.now() - BURST_WINDOW_MS))
        )
      )
    if ((recent?.value ?? 0) >= BURST_LIMIT) {
      throw new ActionError("Trop de messages envoyés en peu de temps. Réessayez dans quelques minutes.")
    }

    const now = new Date()
    const created = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(requestMessage)
        .values({
          requestId: req.id,
          authorId: me.id,
          authorRole: staff ? me.role : "client",
          body: data.body,
          // L'auteur a lu son propre message.
          readByClientAt: staff ? null : now,
          readByStaffAt: staff ? now : null,
        })
        .returning({ publicId: requestMessage.publicId })
      // Qui répond a lu les messages précédents de l'autre partie.
      await markRead(tx, req.id, staff, now)
      return row
    })

    await notifyMessageRecipient({ requestId: req.id, fromStaff: staff })

    revalidateMessagePaths(req.publicId)
    return { id: created.publicId }
  })
}

/** Marque comme lus les messages de l'autre partie sur une demande. */
export async function markMessagesReadAction(requestId: string): Promise<ActionResult<{ updated: number }>> {
  return runAction(async () => {
    const me = await requireUser()
    const publicId = publicIdSchema.parse(requestId)
    const { staff, req } = await requireMessagingAccess(me, publicId)
    const updated = await markRead(db, req.id, staff, new Date())
    if (updated > 0) revalidateMessagePaths(req.publicId)
    return { updated }
  })
}

type Executor = Pick<typeof db, "update">

async function markRead(executor: Executor, requestId: number, staff: boolean, at: Date) {
  const rows = staff
    ? await executor
        .update(requestMessage)
        .set({ readByStaffAt: at })
        .where(
          and(
            eq(requestMessage.requestId, requestId),
            eq(requestMessage.authorRole, "client"),
            isNull(requestMessage.readByStaffAt)
          )
        )
        .returning({ id: requestMessage.id })
    : await executor
        .update(requestMessage)
        .set({ readByClientAt: at })
        .where(
          and(
            eq(requestMessage.requestId, requestId),
            ne(requestMessage.authorRole, "client"),
            isNull(requestMessage.readByClientAt)
          )
        )
        .returning({ id: requestMessage.id })
  return rows.length
}

function revalidateMessagePaths(requestPublicId: string) {
  revalidatePath(`/dashboard/demandes/${requestPublicId}`)
  revalidatePath(`/admin/demandes/${requestPublicId}`)
  // Compteurs de non-lus des layouts.
  revalidatePath("/dashboard", "layout")
  revalidatePath("/admin", "layout")
}
