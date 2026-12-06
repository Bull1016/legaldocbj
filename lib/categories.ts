// Domaines de catégories (table `category`). À garder synchronisé avec le CHECK
// `category_domain_check` de lib/db/schema.ts.
export const CATEGORY_DOMAINS = ["document_type", "legal_template", "resource_article"] as const
export type CategoryDomain = (typeof CATEGORY_DOMAINS)[number]

export const CATEGORY_DOMAIN_LABELS: Record<CategoryDomain, string> = {
  document_type: "Démarches",
  legal_template: "Modèles d'actes",
  resource_article: "Articles",
}

/** Nom de catégorie normalisé pour l'enregistrement : espaces superflus retirés. */
export function cleanCategoryName(name: string) {
  return name.replace(/\s+/g, " ").trim()
}
