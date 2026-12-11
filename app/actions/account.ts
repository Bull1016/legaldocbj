"use server"

import { eq } from "drizzle-orm"
import { headers } from "next/headers"
import { z } from "zod"
import { auth } from "@/lib/auth"
import { db } from "@/lib/db"
import { accountDeletionRequest } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { createAuditLog } from "@/lib/audit"
import { createDeletionToken, eraseAccountWithToken, findDeletionBlocker } from "@/lib/account-deletion"
import { notifyAccountDeleted, notifyAccountDeletionConfirmation } from "@/lib/notifications"
import { logger } from "@/lib/logger"
import { requireUser } from "@/lib/session"

/** Délai minimal entre deux e-mails de confirmation. */
const RESEND_DELAY_MS = 2 * 60 * 1000

const requestSchema = z.object({ password: z.string().min(1, "Saisissez votre mot de passe").max(128) })

/**
 * Première étape de la suppression du compte (lot H) : mot de passe vérifié, puis lien de
 * confirmation envoyé à l'adresse du compte (valable une heure).
 */
export async function requestAccountDeletionAction(raw: unknown): Promise<ActionResult<{ email: string }>> {
  return runAction(async () => {
    const me = await requireUser()
    const input = requestSchema.parse(raw)

    const blocker = await findDeletionBlocker(me.id)
    if (blocker) throw new ActionError(blocker)

    const [previous] = await db
      .select({ createdAt: accountDeletionRequest.createdAt })
      .from(accountDeletionRequest)
      .where(eq(accountDeletionRequest.userId, me.id))
      .limit(1)
    if (previous && Date.now() - previous.createdAt.getTime() < RESEND_DELAY_MS) {
      throw new ActionError("Un e-mail de confirmation vient de vous être envoyé. Consultez votre messagerie.")
    }

    try {
      await auth.api.verifyPassword({ body: { password: input.password }, headers: await headers() })
    } catch (error) {
      logger.info("Suppression de compte : mot de passe refusé", { userId: me.id, error })
      throw new ActionError("Mot de passe incorrect")
    }

    const token = await createDeletionToken(me.id)
    await createAuditLog({
      actorId: me.id,
      actorName: me.name,
      actorRole: me.role,
      action: "ACCOUNT_DELETION_REQUESTED",
      entityType: "user",
      entityId: me.id,
    })
    await notifyAccountDeletionConfirmation({ to: me.email, name: me.name, token })
    return { email: me.email }
  })
}

const tokenSchema = z.string().trim().min(20).max(100)

/**
 * Seconde étape : le lien reçu par e-mail, validé par un clic (jamais à l'ouverture de la
 * page, qu'un antivirus de messagerie peut précharger). Pas de session exigée : le mot de
 * passe a été vérifié à la demande et le jeton prouve l'accès à la boîte.
 */
export async function confirmAccountDeletionAction(token: string): Promise<ActionResult> {
  return runAction(async () => {
    const parsed = tokenSchema.safeParse(token)
    if (!parsed.success) throw new ActionError("Ce lien de suppression n'est plus valable. Recommencez depuis votre espace.")
    const erasure = await eraseAccountWithToken(parsed.data)
    await notifyAccountDeleted({ to: erasure.formerEmail, name: erasure.formerName })
    return undefined
  })
}
