/**
 * Navigation du catalogue par catégorie (lot F1, décision D7). Pur.
 * Les catégories restent gérées en base (`category`, domaine `document_type`) ; cette liste
 * fixe seulement l'ordre et le texte d'introduction des catégories prévues. Une catégorie
 * absente de la liste s'affiche après, par ordre alphabétique.
 */

export type CatalogSectionDef = {
  /** Ancre dans `/services` (#creer…). */
  anchor: string
  /** Nom de la catégorie en base (comparé sans casse ni accents). */
  name: string
  title: string
  intro: string
  /** Section destinée aux entreprises (mise en avant sur l'accueil). */
  business: boolean
}

export const CATALOG_SECTIONS: CatalogSectionDef[] = [
  {
    anchor: "creer",
    name: "Créer",
    title: "Créer une structure",
    intro: "SARL, SUARL, SA, entreprise individuelle, association ou ONG : statuts, immatriculation et formalités.",
    business: true,
  },
  {
    anchor: "modifier",
    name: "Modifier",
    title: "Modifier une société",
    intro: "Siège, gérant, capital, parts sociales ou objet : les décisions et les formalités au RCCM.",
    business: true,
  },
  {
    anchor: "gerer",
    name: "Gérer",
    title: "Gérer au quotidien",
    intro: "Approbation des comptes, domiciliation et secrétariat juridique de votre société.",
    business: true,
  },
  {
    anchor: "fermer",
    name: "Fermer",
    title: "Fermer une société",
    intro: "Dissolution, liquidation et radiation, dans le bon ordre.",
    business: true,
  },
  {
    anchor: "proteger",
    name: "Protéger",
    title: "Protéger votre marque",
    intro: "Dépôt de marque auprès de l'OAPI, valable dans les États membres.",
    business: true,
  },
  {
    anchor: "particuliers",
    name: "Particuliers",
    title: "Démarches des particuliers",
    intro: "Casier judiciaire, certificat de nationalité, actes d'état civil.",
    business: false,
  },
]

export function normalizeCategoryName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .trim()
    .toLowerCase()
}

function anchorFor(name: string): string {
  return normalizeCategoryName(name).replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "autres"
}

export type CatalogService = { name: string; category: string | null; sortOrder: number }

export type CatalogSection<T> = Omit<CatalogSectionDef, "name"> & { name: string; services: T[] }

/**
 * Regroupe les démarches par catégorie : sections prévues dans l'ordre de `CATALOG_SECTIONS`,
 * puis les autres catégories (alphabétique), puis « Autres démarches » (sans catégorie).
 * Dans une section : `sortOrder` croissant, puis nom. Les sections vides sont omises.
 */
export function groupCatalog<T extends CatalogService>(services: T[]): CatalogSection<T>[] {
  const known = new Map(CATALOG_SECTIONS.map((s) => [normalizeCategoryName(s.name), s]))
  const buckets = new Map<string, { name: string; services: T[] }>()
  for (const service of services) {
    const name = service.category?.trim() || ""
    const key = name ? normalizeCategoryName(name) : ""
    const bucket = buckets.get(key) ?? { name, services: [] }
    bucket.services.push(service)
    buckets.set(key, bucket)
  }

  const byOrder = (a: T, b: T) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name, "fr")
  const sections: CatalogSection<T>[] = []
  for (const def of CATALOG_SECTIONS) {
    const bucket = buckets.get(normalizeCategoryName(def.name))
    if (bucket) sections.push({ ...def, services: [...bucket.services].sort(byOrder) })
  }
  const others = [...buckets.entries()]
    .filter(([key]) => key !== "" && !known.has(key))
    .sort(([, a], [, b]) => a.name.localeCompare(b.name, "fr"))
  for (const [, bucket] of others) {
    sections.push({
      anchor: anchorFor(bucket.name),
      name: bucket.name,
      title: bucket.name,
      intro: "",
      business: true,
      services: [...bucket.services].sort(byOrder),
    })
  }
  const uncategorized = buckets.get("")
  if (uncategorized) {
    sections.push({
      anchor: "autres",
      name: "",
      title: "Autres démarches",
      intro: "",
      business: true,
      services: [...uncategorized.services].sort(byOrder),
    })
  }
  return sections
}
