import "server-only"

import { and, count, eq, gt, gte, inArray, lt, sql, type SQL, type AnyColumn } from "drizzle-orm"
import { db } from "@/lib/db"
import { legalAdvice, subscription } from "@/lib/db/schema"
import {
  NO_PLAN_ENTITLEMENTS,
  PRIORITY_PLAN_IDS,
  bestPlan,
  currentPeriod,
  getPlan,
  type PlanEntitlements,
  type PlanId,
} from "@/lib/plans"

// Lot G (décision D5) : point unique qui répond « ce client a-t-il droit à X ? » à partir
// de son abonnement actif. Les promesses affichées (`PLANS[].features`) et les droits
// appliqués ici viennent de la même source (`lib/plans.ts`).

type Executor = Pick<typeof db, "select">

export type ActiveSubscription = {
  id: number
  publicId: string
  plan: PlanId
  startDate: Date
  endDate: Date
}

export type ConsultationQuota = {
  /** null = illimitées. */
  limit: number | null
  used: number
  /** null = illimitées. */
  remaining: number | null
  /** Période de comptage (celle de l'abonnement) ; null sans abonnement. */
  period: { start: Date; end: Date } | null
}

export type Entitlements = PlanEntitlements & {
  subscription: ActiveSubscription | null
  plan: PlanId | null
}

/**
 * Abonnement qui ouvre les droits : statut `active` et échéance non passée (le cron
 * quotidien n'a peut-être pas encore expiré un abonnement échu). Plusieurs sociétés
 * abonnées : la meilleure offre l'emporte.
 */
export async function getActiveSubscription(
  userId: string,
  { executor = db, now = new Date() }: { executor?: Executor; now?: Date } = {}
): Promise<ActiveSubscription | null> {
  const rows = await executor
    .select({
      id: subscription.id,
      publicId: subscription.publicId,
      plan: subscription.plan,
      startDate: subscription.startDate,
      endDate: subscription.endDate,
    })
    .from(subscription)
    .where(and(eq(subscription.userId, userId), eq(subscription.status, "active"), gt(subscription.endDate, now)))
  const best = bestPlan(rows)
  if (!best || !best.endDate || !getPlan(best.plan)) return null
  return { ...best, plan: best.plan as PlanId, endDate: best.endDate }
}

export async function getEntitlements(
  userId: string,
  options: { executor?: Executor; now?: Date } = {}
): Promise<Entitlements> {
  const sub = await getActiveSubscription(userId, options)
  const plan = sub ? getPlan(sub.plan) : undefined
  return {
    ...(plan?.entitlements ?? NO_PLAN_ENTITLEMENTS),
    subscription: sub,
    plan: plan?.id ?? null,
  }
}

/** Offre active du client (pour la tarification des formules incluses), ou null. */
export async function getActivePlan(userId: string, options: { executor?: Executor; now?: Date } = {}) {
  return (await getActiveSubscription(userId, options))?.plan ?? null
}

/**
 * Quota de consultations juridiques sur la période de 30 jours en cours de l'abonnement :
 * nombre de `legal_advice` posées depuis le début de la période.
 */
export async function getConsultationQuota(
  userId: string,
  { executor = db, now = new Date(), entitlements }: { executor?: Executor; now?: Date; entitlements?: Entitlements } = {}
): Promise<ConsultationQuota> {
  const rights = entitlements ?? (await getEntitlements(userId, { executor, now }))
  const period = rights.subscription ? currentPeriod(rights.subscription.startDate, now) : null
  const limit = rights.consultationsPerPeriod
  if (!period) return { limit, used: 0, remaining: limit === null ? null : 0, period }
  const [row] = await executor
    .select({ value: count() })
    .from(legalAdvice)
    .where(and(eq(legalAdvice.userId, userId), gte(legalAdvice.createdAt, period.start), lt(legalAdvice.createdAt, period.end)))
  const used = row?.value ?? 0
  return { limit, used, remaining: limit === null ? null : Math.max(0, limit - used), period }
}

/**
 * Le client a-t-il des demandes prioritaires ? Expression SQL (pour trier et marquer les
 * listes du back-office) : un abonnement actif, non échu, d'une offre prioritaire.
 */
export function prioritySql(userIdColumn: AnyColumn): SQL<boolean> {
  if (PRIORITY_PLAN_IDS.length === 0) return sql<boolean>`false`
  return sql<boolean>`exists (select 1 from ${subscription} where ${subscription.userId} = ${userIdColumn} and ${subscription.status} = 'active' and ${subscription.endDate} > now() and ${inArray(subscription.plan, PRIORITY_PLAN_IDS)})`
}
