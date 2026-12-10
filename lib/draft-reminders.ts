import "server-only"

import { and, eq, gte, isNull, lte, ne, notLike, or } from "drizzle-orm"
import { db } from "@/lib/db"
import { documentType, emailPreference, request, user } from "@/lib/db/schema"
import { absoluteAppUrl, notifyDraftReminder } from "@/lib/notifications"

const DAY_MS = 24 * 60 * 60 * 1000

/** Première relance un jour après la dernière activité, seconde deux jours plus tard (J+3). */
export const DRAFT_REMINDER_FIRST_DELAY_DAYS = 1
export const DRAFT_REMINDER_SECOND_DELAY_DAYS = 2
/** Brouillons plus anciens ignorés : pas de relance massive des brouillons oubliés de longue date. */
export const DRAFT_REMINDER_MAX_AGE_DAYS = 14
export const DRAFT_REMINDER_MAX = 2

/** Lien de désinscription (page de confirmation ; l'en-tête List-Unsubscribe vise la route API). */
export function unsubscribePageUrl(token: string) {
  return absoluteAppUrl(`/desinscription?token=${token}`)
}

export function unsubscribeOneClickUrl(token: string) {
  return absoluteAppUrl(`/api/unsubscribe?token=${token}`)
}

/** Jeton de désinscription du compte (préférences créées à la première relance). */
async function unsubscribeTokenFor(userId: string): Promise<string | null> {
  await db.insert(emailPreference).values({ userId }).onConflictDoNothing()
  const [pref] = await db
    .select({ token: emailPreference.unsubscribeToken, optOut: emailPreference.draftRemindersOptOutAt })
    .from(emailPreference)
    .where(eq(emailPreference.userId, userId))
  return pref && !pref.optOut ? pref.token : null
}

/**
 * Relance les brouillons non payés (cron quotidien) : une fois à J+1 de la dernière
 * activité, une fois encore deux jours après la première relance, jamais plus. Les comptes
 * désinscrits ou anonymisés sont ignorés. Chaque relance est réservée par une mise à jour
 * conditionnelle avant l'envoi : une double exécution n'envoie pas deux e-mails.
 */
export async function sendDraftReminders(now = new Date(), limit = 200): Promise<number> {
  const daysAgo = (days: number) => new Date(now.getTime() - days * DAY_MS)

  const candidates = await db
    .select({
      id: request.id,
      publicId: request.publicId,
      reference: request.reference,
      count: request.draftReminderCount,
      userId: user.id,
      email: user.email,
      name: user.name,
      documentTypeName: documentType.name,
    })
    .from(request)
    .innerJoin(user, eq(user.id, request.userId))
    .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
    .leftJoin(emailPreference, eq(emailPreference.userId, user.id))
    .where(
      and(
        eq(request.status, "draft"),
        ne(request.paymentStatus, "paid"),
        eq(user.role, "client"),
        eq(user.emailVerified, true),
        notLike(user.email, "anonymized-%@invalid.local"),
        isNull(emailPreference.draftRemindersOptOutAt),
        gte(request.updatedAt, daysAgo(DRAFT_REMINDER_MAX_AGE_DAYS)),
        or(
          and(eq(request.draftReminderCount, 0), lte(request.updatedAt, daysAgo(DRAFT_REMINDER_FIRST_DELAY_DAYS))),
          and(eq(request.draftReminderCount, 1), lte(request.draftReminderSentAt, daysAgo(DRAFT_REMINDER_SECOND_DELAY_DAYS)))
        )
      )
    )
    .limit(limit)

  let sent = 0
  for (const draft of candidates) {
    const token = await unsubscribeTokenFor(draft.userId)
    if (!token) continue
    // Réserver d'abord (compteur attendu) ; updatedAt reste celui de la dernière activité du client.
    const [claimed] = await db
      .update(request)
      .set({ draftReminderCount: draft.count + 1, draftReminderSentAt: now })
      .where(and(eq(request.id, draft.id), eq(request.draftReminderCount, draft.count), eq(request.status, "draft")))
      .returning({ id: request.id })
    if (!claimed) continue
    await notifyDraftReminder({
      to: draft.email,
      name: draft.name,
      requestPublicId: draft.publicId,
      reference: draft.reference,
      documentTypeName: draft.documentTypeName,
      attempt: draft.count + 1,
      unsubscribeUrl: unsubscribePageUrl(token),
      oneClickUrl: unsubscribeOneClickUrl(token),
    })
    sent++
  }
  return sent
}

/** Désinscription des relances par jeton ; vrai si le jeton existe (idempotent). */
export async function unsubscribeFromDraftReminders(token: string): Promise<boolean> {
  const [pref] = await db
    .select({ userId: emailPreference.userId, optOut: emailPreference.draftRemindersOptOutAt })
    .from(emailPreference)
    .where(eq(emailPreference.unsubscribeToken, token))
  if (!pref) return false
  if (!pref.optOut) {
    const now = new Date()
    await db
      .update(emailPreference)
      .set({ draftRemindersOptOutAt: now, updatedAt: now })
      .where(and(eq(emailPreference.userId, pref.userId), isNull(emailPreference.draftRemindersOptOutAt)))
  }
  return true
}
