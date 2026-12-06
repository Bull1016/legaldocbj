import "server-only"

import { and, asc, eq, sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { contentCategory } from "@/lib/db/schema"
import { ActionError } from "@/lib/action-error"
import { cleanCategoryName, type CategoryDomain } from "@/lib/categories"

type DatabaseClient = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]

export type CategoryRow = { id: number; name: string }

/** Catégories d'un domaine, triées par nom. Appelant : vérifier le rôle avant. */
export function listCategories(domain: CategoryDomain, client: DatabaseClient = db): Promise<CategoryRow[]> {
  return client
    .select({ id: contentCategory.id, name: contentCategory.name })
    .from(contentCategory)
    .where(eq(contentCategory.domain, domain))
    .orderBy(asc(contentCategory.name))
}

/** Catégorie du domaine portant ce nom (casse et espaces ignorés), ou null. */
export async function findCategoryByName(
  domain: CategoryDomain,
  name: string,
  client: DatabaseClient = db
): Promise<CategoryRow | null> {
  const [row] = await client
    .select({ id: contentCategory.id, name: contentCategory.name })
    .from(contentCategory)
    .where(and(eq(contentCategory.domain, domain), sql`lower(${contentCategory.name}) = lower(${cleanCategoryName(name)})`))
    .limit(1)
  return row ?? null
}

/**
 * Vérifie qu'un identifiant envoyé par le client désigne bien une catégorie de ce domaine
 * (jamais faire confiance à l'id seul : une catégorie d'articles ne doit pas classer une démarche).
 */
export async function resolveCategory(
  domain: CategoryDomain,
  id: number,
  client: DatabaseClient = db
): Promise<CategoryRow> {
  const [row] = await client
    .select({ id: contentCategory.id, name: contentCategory.name })
    .from(contentCategory)
    .where(and(eq(contentCategory.id, id), eq(contentCategory.domain, domain)))
    .limit(1)
  if (!row) throw new ActionError("Catégorie introuvable")
  return row
}
