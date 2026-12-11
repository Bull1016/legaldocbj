import "server-only"

import type { MetadataRoute } from "next"
import { and, eq, isNull } from "drizzle-orm"
import { db } from "@/lib/db"
import { documentType, resourceArticle } from "@/lib/db/schema"
import { absoluteUrl } from "@/lib/seo"

/** Pages publiques fixes, indexables. */
export const STATIC_SITEMAP_PATHS: { path: string; priority: number; changeFrequency: "daily" | "weekly" | "monthly" | "yearly" }[] = [
  { path: "/", priority: 1, changeFrequency: "daily" },
  { path: "/services", priority: 0.9, changeFrequency: "daily" },
  { path: "/a-propos", priority: 0.5, changeFrequency: "monthly" },
  { path: "/abonnements", priority: 0.6, changeFrequency: "monthly" },
  { path: "/modeles-juridiques", priority: 0.6, changeFrequency: "weekly" },
  { path: "/ressources", priority: 0.6, changeFrequency: "weekly" },
  { path: "/conseil-juridique", priority: 0.5, changeFrequency: "monthly" },
  { path: "/simulateur", priority: 0.5, changeFrequency: "monthly" },
  { path: "/quiz-forme-juridique", priority: 0.5, changeFrequency: "monthly" },
  { path: "/faq", priority: 0.4, changeFrequency: "monthly" },
  { path: "/mentions-legales", priority: 0.1, changeFrequency: "yearly" },
  { path: "/cgu", priority: 0.1, changeFrequency: "yearly" },
  { path: "/confidentialite", priority: 0.1, changeFrequency: "yearly" },
]

/**
 * Sitemap (lot F4) : pages fixes, démarches actives, articles publiés non archivés.
 * Les modèles d'actes n'ont pas de page propre : la bibliothèque est dans les pages fixes.
 */
export async function buildSitemap(): Promise<MetadataRoute.Sitemap> {
  const [services, articles] = await Promise.all([
    db
      .select({ slug: documentType.slug, updatedAt: documentType.updatedAt })
      .from(documentType)
      .where(eq(documentType.active, true)),
    db
      .select({ slug: resourceArticle.slug, updatedAt: resourceArticle.updatedAt })
      .from(resourceArticle)
      .where(and(eq(resourceArticle.published, true), eq(resourceArticle.country, "BJ"), isNull(resourceArticle.archivedAt))),
  ])

  return [
    ...STATIC_SITEMAP_PATHS.map(({ path, priority, changeFrequency }) => ({ url: absoluteUrl(path), priority, changeFrequency })),
    ...services.map((s) => ({
      url: absoluteUrl(`/services/${s.slug}`),
      lastModified: s.updatedAt,
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...articles.map((a) => ({
      url: absoluteUrl(`/ressources/${a.slug}`),
      lastModified: a.updatedAt,
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ]
}
