"use server"

import { and, count, eq, gte } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { legalAdvice } from "@/lib/db/schema"
import { getSessionUser } from "@/lib/session"
import { LEGAL_ADVICE_CATEGORIES } from "@/lib/legal-advice"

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

  const [created] = await db
    .insert(legalAdvice)
    .values({
      userId: user.id,
      subject: parsed.data.subject,
      category: parsed.data.category,
      description: parsed.data.description,
      status: "pending",
    })
    .returning({ id: legalAdvice.id })

  revalidatePath("/dashboard")
  return { success: true as const, id: created.id }
}
