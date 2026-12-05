"use server"

import { and, desc, eq, inArray, isNull } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { publicIdSchema } from "@/lib/public-id"
import { db } from "@/lib/db"
import { company, subscription } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { createAuditLog } from "@/lib/audit"
import { createFedaPayTransaction, getFedaPayConfig } from "@/lib/fedapay"
import { PAYABLE_PLAN_IDS, getPlan } from "@/lib/plans"
import { getSessionUser, requireUser } from "@/lib/session"
import { sql } from "drizzle-orm"

const planSchema = z.enum(PAYABLE_PLAN_IDS)

/**
 * Souscription ou renouvellement. Si la société a déjà un abonnement actif sur
 * la même offre, le paiement le prolonge de 30 jours ; sinon un abonnement
 * `pending` est créé et activé au paiement (l'ancien est alors arrêté).
 */
export async function createSubscriptionPaymentAction(planId: string) {
  const user = await getSessionUser()
  if (!user) {
    return { success: false as const, code: "unauthorized" as const }
  }

  const parsedPlan = planSchema.safeParse(planId)
  const plan = parsedPlan.success ? getPlan(parsedPlan.data) : undefined
  if (!parsedPlan.success || !plan?.price) {
    return {
      success: false as const,
      code: "invalid_plan" as const,
      error: "Plan d'abonnement invalide ou sur devis.",
    }
  }

  // Validate configuration before any persistence or external request.
  getFedaPayConfig()

  const target = await db.transaction(async (tx) => {
    // Serialize company/subscription creation for this user across instances.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`subscription:${user.id}`}))`)

    let [userCompany] = await tx.select().from(company).where(eq(company.userId, user.id)).limit(1)

    if (!userCompany) {
      ;[userCompany] = await tx
        .insert(company)
        .values({
          userId: user.id,
          name: `Entreprise de ${user.name}`,
          legalForm: "SARL",
          status: "in_creation",
        })
        .returning()
    }

    const [active] = await tx
      .select()
      .from(subscription)
      .where(and(eq(subscription.companyId, userCompany.id), eq(subscription.status, "active")))
      .orderBy(desc(subscription.endDate))
      .limit(1)
    if (active && active.plan === plan.id) {
      return { subscriptionId: active.id, price: plan.price!, renewal: true }
    }

    let [pendingSubscription] = await tx
      .select()
      .from(subscription)
      .where(and(eq(subscription.companyId, userCompany.id), eq(subscription.status, "pending")))
      .limit(1)

    // Une souscription en attente sur une autre offre est remplacée.
    if (pendingSubscription && pendingSubscription.plan !== plan.id) {
      await tx.update(subscription).set({ status: "canceled", canceledAt: new Date() }).where(eq(subscription.id, pendingSubscription.id))
      pendingSubscription = undefined as unknown as typeof pendingSubscription
    }

    if (!pendingSubscription) {
      ;[pendingSubscription] = await tx
        .insert(subscription)
        .values({
          companyId: userCompany.id,
          userId: user.id,
          plan: plan.id,
          status: "pending",
          price: plan.price!,
        })
        .returning()
    }

    return { subscriptionId: pendingSubscription.id, price: plan.price!, renewal: false }
  })

  // Appels FedaPay hors transaction SQL (verrou propre au paiement dans createFedaPayTransaction).
  const result = await createFedaPayTransaction({
    userId: user.id,
    userEmail: user.email,
    userName: user.name,
    target: { subscriptionId: target.subscriptionId },
    amount: target.price,
    description: `${target.renewal ? "Renouvellement" : "Abonnement"} LegalDoc BJ - ${plan.name} (30 jours)`,
  })

  revalidatePath("/dashboard")
  revalidatePath("/dashboard/abonnement")
  return result.success ? result : { ...result, code: "payment_error" as const }
}

/**
 * Résiliation : l'abonnement reste actif jusqu'à son échéance, n'est plus
 * rappelé et passe en `canceled` à l'échéance (tâche quotidienne).
 */
export async function cancelSubscriptionAction(subscriptionId: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireUser()
    const publicId = publicIdSchema.parse(subscriptionId)

    await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(subscription)
        .set({ canceledAt: new Date() })
        .where(
          and(
            eq(subscription.publicId, publicId),
            eq(subscription.userId, me.id),
            inArray(subscription.status, ["active"]),
            isNull(subscription.canceledAt)
          )
        )
        .returning({ id: subscription.id, plan: subscription.plan, endDate: subscription.endDate })
      if (!updated) throw new ActionError("Abonnement introuvable ou déjà résilié")

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "SUBSCRIPTION_CANCELED",
          entityType: "subscription",
          entityId: updated.id,
          details: { plan: updated.plan, endDate: updated.endDate?.toISOString() },
        },
        tx
      )
    })

    revalidatePath("/dashboard/abonnement")
    return undefined
  })
}

/** Annule une résiliation programmée tant que l'échéance n'est pas passée. */
export async function resumeSubscriptionAction(subscriptionId: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireUser()
    const publicId = publicIdSchema.parse(subscriptionId)
    const [updated] = await db
      .update(subscription)
      .set({ canceledAt: null })
      .where(and(eq(subscription.publicId, publicId), eq(subscription.userId, me.id), eq(subscription.status, "active")))
      .returning({ id: subscription.id })
    if (!updated) throw new ActionError("Abonnement introuvable")
    revalidatePath("/dashboard/abonnement")
    return undefined
  })
}
