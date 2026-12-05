"use server"

import { and, eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { company, obligation } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { COMPANY_STATUSES, LEGAL_FORMS, OBLIGATION_CATEGORIES } from "@/lib/company"
import { requireUser } from "@/lib/session"
import { publicIdSchema } from "@/lib/public-id"

const companySchema = z.object({
  id: publicIdSchema.optional(),
  name: z.string().trim().min(1, "La dénomination est obligatoire").max(200),
  legalForm: z.enum(LEGAL_FORMS, { error: "Forme juridique inconnue" }),
  status: z.enum(COMPANY_STATUSES),
  rccm: z.string().trim().max(50, "N° RCCM trop long").optional(),
  // IFU béninois : 13 chiffres.
  ifu: z
    .string()
    .trim()
    .regex(/^(\d{13})?$/, "L'IFU comporte 13 chiffres")
    .optional(),
  capital: z.number().int().min(0, "Capital invalide").max(1_000_000_000_000),
  address: z.string().trim().max(300).optional(),
  city: z.string().trim().max(100).optional(),
})

export type CompanyInput = z.input<typeof companySchema>

export async function saveCompanyAction(raw: CompanyInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const me = await requireUser()
    const input = companySchema.parse(raw)
    const values = {
      name: input.name,
      legalForm: input.legalForm,
      status: input.status,
      rccm: input.rccm || null,
      ifu: input.ifu || null,
      capital: input.capital,
      address: input.address || null,
      city: input.city || "Cotonou",
    }
    let id: string
    if (input.id) {
      const [updated] = await db
        .update(company)
        .set({ ...values, updatedAt: new Date() })
        .where(and(eq(company.publicId, input.id), eq(company.userId, me.id)))
        .returning({ publicId: company.publicId })
      if (!updated) throw new ActionError("Entreprise introuvable")
      id = updated.publicId
    } else {
      const [created] = await db
        .insert(company)
        .values({ ...values, userId: me.id })
        .returning({ publicId: company.publicId })
      id = created.publicId
    }
    revalidatePath("/dashboard/entreprise")
    return { id }
  })
}

const obligationSchema = z.object({
  id: publicIdSchema.optional(),
  companyId: publicIdSchema,
  title: z.string().trim().min(1, "L'intitulé est obligatoire").max(200),
  description: z.string().trim().max(1000).optional(),
  category: z.enum(OBLIGATION_CATEGORIES),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Date invalide"),
})

export type ObligationInput = z.input<typeof obligationSchema>

/** Entreprise de l'utilisateur désignée par son UUID public → id interne. */
async function ownCompanyId(companyPublicId: string, userId: string) {
  const [owned] = await db
    .select({ id: company.id })
    .from(company)
    .where(and(eq(company.publicId, companyPublicId), eq(company.userId, userId)))
    .limit(1)
  if (!owned) throw new ActionError("Entreprise introuvable")
  return owned.id
}

export async function saveObligationAction(raw: ObligationInput): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireUser()
    const input = obligationSchema.parse(raw)
    const companyId = await ownCompanyId(input.companyId, me.id)
    // Échéance à midi UTC pour éviter les décalages de fuseau sur la date affichée.
    const dueDate = new Date(`${input.dueDate}T12:00:00Z`)
    if (Number.isNaN(dueDate.getTime())) throw new ActionError("Date invalide")

    const values = {
      title: input.title,
      description: input.description || null,
      category: input.category,
      dueDate,
      reminderSentAt: null,
      updatedAt: new Date(),
    }
    if (input.id) {
      const [updated] = await db
        .update(obligation)
        .set(values)
        .where(and(eq(obligation.publicId, input.id), eq(obligation.companyId, companyId)))
        .returning({ id: obligation.id })
      if (!updated) throw new ActionError("Obligation introuvable")
    } else {
      await db.insert(obligation).values({ ...values, companyId })
    }
    revalidatePath("/dashboard/entreprise")
    return undefined
  })
}

/** Obligation de l'utilisateur désignée par son UUID public → id interne. */
async function ownObligation(obligationPublicId: string, userId: string) {
  const [row] = await db
    .select({ id: obligation.id })
    .from(obligation)
    .innerJoin(company, eq(company.id, obligation.companyId))
    .where(and(eq(obligation.publicId, obligationPublicId), eq(company.userId, userId)))
    .limit(1)
  if (!row) throw new ActionError("Obligation introuvable")
  return row.id
}

export async function setObligationDoneAction(obligationId: string, done: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireUser()
    const input = z.object({ id: publicIdSchema, done: z.boolean() }).parse({ id: obligationId, done })
    const id = await ownObligation(input.id, me.id)
    await db
      .update(obligation)
      .set({
        status: input.done ? "completed" : "pending",
        completedAt: input.done ? new Date() : null,
        updatedAt: new Date(),
      })
      .where(eq(obligation.id, id))
    revalidatePath("/dashboard/entreprise")
    return undefined
  })
}

export async function deleteObligationAction(obligationId: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireUser()
    const id = await ownObligation(publicIdSchema.parse(obligationId), me.id)
    await db.delete(obligation).where(eq(obligation.id, id))
    revalidatePath("/dashboard/entreprise")
    return undefined
  })
}
