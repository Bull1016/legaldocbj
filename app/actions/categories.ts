"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { contentCategory } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { createAuditLog } from "@/lib/audit"
import { requireAdmin } from "@/lib/authz"
import { CATEGORY_DOMAINS, cleanCategoryName } from "@/lib/categories"
import { findCategoryByName, type CategoryRow } from "@/lib/category-store"

const ADMIN_PATHS = {
  document_type: "/admin/demarches",
  legal_template: "/admin/modeles",
  resource_article: "/admin/articles",
} as const

const createCategorySchema = z.object({
  domain: z.enum(CATEGORY_DOMAINS, { error: "Type de catégorie inconnu" }),
  name: z
    .string({ error: "Nom de catégorie invalide" })
    .transform(cleanCategoryName)
    .pipe(z.string().min(1, "Le nom de la catégorie est obligatoire").max(100, "Nom de catégorie trop long (100 caractères maximum)")),
})

/**
 * Crée une catégorie (admin). Si une catégorie de même nom existe déjà dans ce domaine
 * (casse et espaces ignorés), elle est renvoyée au lieu d'être dupliquée.
 */
export async function createCategoryAction(raw: z.input<typeof createCategorySchema>): Promise<ActionResult<CategoryRow>> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = createCategorySchema.parse(raw)

    const category = await db.transaction(async (tx) => {
      const existing = await findCategoryByName(input.domain, input.name, tx)
      if (existing) return existing

      const [created] = await tx
        .insert(contentCategory)
        .values({ domain: input.domain, name: input.name })
        // Création simultanée du même nom : l'index unique (domain, lower(name)) tranche.
        .onConflictDoNothing()
        .returning({ id: contentCategory.id, name: contentCategory.name })
      if (!created) {
        const winner = await findCategoryByName(input.domain, input.name, tx)
        if (!winner) throw new ActionError("Impossible de créer la catégorie. Réessayez.")
        return winner
      }

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "CATEGORY_CREATED",
          entityType: "category",
          entityId: created.id,
          details: { domain: input.domain, name: created.name },
        },
        tx
      )
      return created
    })

    revalidatePath(ADMIN_PATHS[input.domain])
    return category
  })
}
