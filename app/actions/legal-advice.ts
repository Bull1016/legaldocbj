"use server"

import { and, count, eq, gte, ne, sql } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { legalAdvice } from "@/lib/db/schema"
import { getSessionUser } from "@/lib/session"
import { LEGAL_ADVICE_CATEGORIES } from "@/lib/legal-advice"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { createAuditLog } from "@/lib/audit"
import { requireStaff } from "@/lib/authz"
import { notifyLegalAdviceAnswered } from "@/lib/notifications"
import { isStaff } from "@/lib/roles"
import { publicIdSchema } from "@/lib/public-id"
import { user as userTable } from "@/lib/db/schema"
import { getConsultationQuota, getEntitlements } from "@/lib/entitlements"
import { planName } from "@/lib/plans"

const MAX_REQUESTS_PER_DAY = 5

const legalAdviceSchema = z.object({
  subject: z.string().trim().min(1, "Le sujet est obligatoire.").max(200, "Sujet trop long (200 caractères maximum)."),
  category: z.enum(LEGAL_ADVICE_CATEGORIES, { error: "Catégorie inconnue." }),
  description: z
    .string()
    .trim()
    .min(1, "La description est obligatoire.")
    .max(5000, "Description trop longue (5000 caractères maximum)."),
})

export async function createLegalAdviceAction(rawInput: unknown) {
  const user = await getSessionUser()
  if (!user) {
    return { success: false as const, code: "unauthorized" as const }
  }

  const parsed = legalAdviceSchema.safeParse(rawInput)
  if (!parsed.success) {
    return {
      success: false as const,
      code: "invalid_input" as const,
      error: parsed.error.issues[0]?.message ?? "Données invalides.",
    }
  }

  // Limitation de débit simple, par utilisateur, persistée en base.
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000)
  const [recent] = await db
    .select({ value: count() })
    .from(legalAdvice)
    .where(and(eq(legalAdvice.userId, user.id), gte(legalAdvice.createdAt, since)))
  if ((recent?.value ?? 0) >= MAX_REQUESTS_PER_DAY) {
    return {
      success: false as const,
      code: "rate_limited" as const,
      error: "Vous avez déjà envoyé plusieurs demandes aujourd'hui. Réessayez demain.",
    }
  }

  // Quota de consultations de l'abonnement (lot G, D5), contrôlé sous verrou : deux envois
  // simultanés ne peuvent pas dépasser le quota.
  const outcome = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`legal-advice:${user.id}`}))`)
    const entitlements = await getEntitlements(user.id, { executor: tx })
    const quota = await getConsultationQuota(user.id, { executor: tx, entitlements })
    if (quota.remaining !== null && quota.remaining <= 0) {
      return {
        success: false as const,
        code: "quota_reached" as const,
        error: !entitlements.subscription
          ? "Les consultations juridiques sont réservées aux abonnés. Choisissez une offre pour poser votre question."
          : `Vous avez utilisé la consultation incluse dans votre abonnement pour cette période. Prochaine consultation disponible le ${quota.period!.end.toLocaleDateString("fr-FR", { timeZone: "Africa/Porto-Novo" })}, ou passez au ${planName("pro")} (consultations illimitées).`,
      }
    }

    const [created] = await tx
      .insert(legalAdvice)
      .values({
        userId: user.id,
        subject: parsed.data.subject,
        category: parsed.data.category,
        description: parsed.data.description,
        status: "pending",
      })
      .returning({ publicId: legalAdvice.publicId })
    return { success: true as const, id: created.publicId }
  })
  if (!outcome.success) return outcome

  revalidatePath("/dashboard/conseils")
  revalidatePath("/admin/conseils")
  revalidatePath("/dashboard/abonnement")
  return { success: true as const, id: outcome.id }
}

const idSchema = publicIdSchema

/** `id` : UUID public (chemins des pages). */
function revalidateAdvice(id: string) {
  revalidatePath(`/admin/conseils/${id}`)
  revalidatePath("/admin/conseils")
  revalidatePath(`/dashboard/conseils/${id}`)
  revalidatePath("/dashboard/conseils")
}

/** Prise en charge (ou désassignation) d'une question par un membre du personnel. */
export async function assignLegalAdviceAction(id: string, agentId: string | null): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireStaff()
    const input = z.object({ id: idSchema, agentId: z.string().min(1).max(100).nullable() }).parse({ id, agentId })

    await db.transaction(async (tx) => {
      const [advice] = await tx.select().from(legalAdvice).where(eq(legalAdvice.publicId, input.id)).for("update")
      if (!advice) throw new ActionError("Question introuvable")
      if (advice.status === "closed") throw new ActionError("Cette question est clôturée")

      if (input.agentId) {
        const [agent] = await tx
          .select({ role: userTable.role })
          .from(userTable)
          .where(eq(userTable.id, input.agentId))
          .limit(1)
        if (!agent || !isStaff(agent.role)) throw new ActionError("Juriste introuvable")
      }

      await tx
        .update(legalAdvice)
        .set({
          assignedAgentId: input.agentId,
          // Une question déjà répondue garde son statut.
          status: advice.status === "answered" ? "answered" : input.agentId ? "assigned" : "pending",
          updatedAt: new Date(),
        })
        .where(eq(legalAdvice.id, advice.id))

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "LEGAL_ADVICE_ASSIGNED",
          entityType: "legal_advice",
          entityId: advice.id,
          details: { from: advice.assignedAgentId, to: input.agentId },
        },
        tx
      )
    })

    revalidateAdvice(input.id)
    return undefined
  })
}

const answerSchema = z.object({
  id: idSchema,
  response: z
    .string()
    .trim()
    .min(1, "La réponse est obligatoire")
    .max(10000, "Réponse trop longue (10 000 caractères maximum)"),
})

/** Réponse (ou correction de la réponse) ; le client est prévenu par e-mail. */
export async function answerLegalAdviceAction(id: string, response: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireStaff()
    const input = answerSchema.parse({ id, response })

    const client = await db.transaction(async (tx) => {
      const [advice] = await tx.select().from(legalAdvice).where(eq(legalAdvice.publicId, input.id)).for("update")
      if (!advice) throw new ActionError("Question introuvable")
      if (advice.status === "closed") throw new ActionError("Cette question est clôturée")

      await tx
        .update(legalAdvice)
        .set({
          response: input.response,
          status: "answered",
          answeredBy: me.id,
          answeredAt: new Date(),
          assignedAgentId: advice.assignedAgentId ?? me.id,
          updatedAt: new Date(),
        })
        .where(eq(legalAdvice.id, advice.id))

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "LEGAL_ADVICE_ANSWERED",
          entityType: "legal_advice",
          entityId: advice.id,
          details: { firstAnswer: !advice.response },
        },
        tx
      )

      const [owner] = await tx
        .select({ email: userTable.email, name: userTable.name })
        .from(userTable)
        .where(eq(userTable.id, advice.userId))
        .limit(1)
      return owner ? { ...owner, subject: advice.subject } : null
    })

    if (client) {
      await notifyLegalAdviceAnswered({ to: client.email, name: client.name, advicePublicId: input.id, subject: client.subject })
    }
    revalidateAdvice(input.id)
    return undefined
  })
}

export async function closeLegalAdviceAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireStaff()
    const adviceId = idSchema.parse(id)
    await db.transaction(async (tx) => {
      const [updated] = await tx
        .update(legalAdvice)
        .set({ status: "closed", updatedAt: new Date() })
        .where(and(eq(legalAdvice.publicId, adviceId), ne(legalAdvice.status, "closed")))
        .returning({ id: legalAdvice.id })
      if (!updated) throw new ActionError("Question introuvable ou déjà clôturée")
      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "LEGAL_ADVICE_CLOSED",
          entityType: "legal_advice",
          entityId: updated.id,
        },
        tx
      )
    })
    revalidateAdvice(adviceId)
    return undefined
  })
}
