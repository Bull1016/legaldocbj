import { and, eq, gt, isNotNull, isNull, lte } from "drizzle-orm"
import { NextResponse } from "next/server"
import { alertOps } from "@/lib/alerts"
import { issueMissingInvoices } from "@/lib/invoices"
import { sendDraftReminders } from "@/lib/draft-reminders"
import { logger } from "@/lib/logger"
import { createAuditLog } from "@/lib/audit"
import { db } from "@/lib/db"
import { company, obligation, subscription, user } from "@/lib/db/schema"
import { notifyObligationDue, notifySubscriptionExpiring } from "@/lib/notifications"
import { SUBSCRIPTION_REMINDER_DAYS, addDays, planName } from "@/lib/plans"

const OBLIGATION_REMINDER_DAYS = 7
const BATCH_SIZE = 200

// Tâche quotidienne (vercel.json) : échéance des abonnements, rappels, reçus manquants et relance des brouillons.
async function run(incomingRequest: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (!cronSecret) {
    return NextResponse.json({ error: "CRON_SECRET non configuré" }, { status: 503 })
  }
  if (incomingRequest.headers.get("authorization") !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Non autorisé" }, { status: 401 })
  }

  const now = new Date()

  // 1. Abonnements arrivés à échéance : résiliés → canceled, sinon expired.
  const expiredCanceled = await db
    .update(subscription)
    .set({ status: "canceled" })
    .where(and(eq(subscription.status, "active"), lte(subscription.endDate, now), isNotNull(subscription.canceledAt)))
    .returning({ id: subscription.id })
  const expired = await db
    .update(subscription)
    .set({ status: "expired" })
    .where(and(eq(subscription.status, "active"), lte(subscription.endDate, now), isNull(subscription.canceledAt)))
    .returning({ id: subscription.id })

  // 2. Rappel avant échéance (une seule fois par période).
  const expiring = await db
    .select({
      id: subscription.id,
      plan: subscription.plan,
      endDate: subscription.endDate,
      email: user.email,
      name: user.name,
    })
    .from(subscription)
    .innerJoin(user, eq(user.id, subscription.userId))
    .where(
      and(
        eq(subscription.status, "active"),
        isNull(subscription.canceledAt),
        isNull(subscription.reminderSentAt),
        gt(subscription.endDate, now),
        lte(subscription.endDate, addDays(now, SUBSCRIPTION_REMINDER_DAYS))
      )
    )
    .limit(BATCH_SIZE)

  for (const sub of expiring) {
    // Marquer d'abord : en cas de double exécution, pas de double e-mail.
    const [claimed] = await db
      .update(subscription)
      .set({ reminderSentAt: now })
      .where(and(eq(subscription.id, sub.id), isNull(subscription.reminderSentAt)))
      .returning({ id: subscription.id })
    if (claimed && sub.endDate) {
      await notifySubscriptionExpiring({ to: sub.email, name: sub.name, planName: planName(sub.plan), endDate: sub.endDate })
    }
  }

  // 3. Rappel des obligations à venir.
  const dueSoon = await db
    .select({
      id: obligation.id,
      title: obligation.title,
      dueDate: obligation.dueDate,
      companyName: company.name,
      email: user.email,
      name: user.name,
    })
    .from(obligation)
    .innerJoin(company, eq(company.id, obligation.companyId))
    .innerJoin(user, eq(user.id, company.userId))
    .where(
      and(
        eq(obligation.status, "pending"),
        isNull(obligation.reminderSentAt),
        gt(obligation.dueDate, now),
        lte(obligation.dueDate, addDays(now, OBLIGATION_REMINDER_DAYS))
      )
    )
    .limit(BATCH_SIZE)

  for (const item of dueSoon) {
    const [claimed] = await db
      .update(obligation)
      .set({ reminderSentAt: now, updatedAt: now })
      .where(and(eq(obligation.id, item.id), isNull(obligation.reminderSentAt)))
      .returning({ id: obligation.id })
    if (claimed) {
      await notifyObligationDue({
        to: item.email,
        name: item.name,
        companyName: item.companyName,
        title: item.title,
        dueDate: item.dueDate,
      })
    }
  }

  // 4. Reçus manquants des paiements approuvés (antérieurs aux reçus, ou filet de sécurité).
  const invoicesIssued = await issueMissingInvoices(BATCH_SIZE)

  // 5. Relance des brouillons non payés (J+1 puis J+3, une fois chacune).
  const draftReminders = await sendDraftReminders(now, BATCH_SIZE)

  const summary = {
    subscriptionsExpired: expired.length,
    subscriptionsCanceled: expiredCanceled.length,
    subscriptionReminders: expiring.length,
    obligationReminders: dueSoon.length,
    invoicesIssued,
    draftReminders,
  }

  await createAuditLog({
    actorId: "system:daily",
    actorName: "Tâche quotidienne",
    actorRole: "system",
    action: "SUBSCRIPTIONS_DAILY_JOB",
    entityType: "cron",
    details: summary,
  })

  return NextResponse.json(summary)
}

export async function GET(incomingRequest: Request) {
  const started = Date.now()
  try {
    const response = await run(incomingRequest)
    if (response.ok) logger.info("Tâche quotidienne (abonnements, rappels) terminée", { job: "cron-daily", durationMs: Date.now() - started })
    return response
  } catch (error) {
    await alertOps("cron-daily", "Tâche quotidienne (abonnements, rappels) en échec", { error, durationMs: Date.now() - started })
    return NextResponse.json({ error: "Échec de la tâche" }, { status: 500 })
  }
}
