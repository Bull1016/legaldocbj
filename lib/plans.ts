// Source unique des offres d'abonnement : prix facturé, promesses affichées et droits
// appliqués (lot G, décision D5). Chaque point de `features` correspond à un droit de
// `entitlements` réellement appliqué par `lib/entitlements.ts` : ne jamais ajouter une
// promesse sans le droit qui la tient. Module PUR (partagé client / serveur).

export const SUBSCRIPTION_PERIOD_DAYS = 30
export const SUBSCRIPTION_REMINDER_DAYS = 5

export const PLAN_IDS = ["starter", "pro", "enterprise"] as const
export type PlanId = (typeof PLAN_IDS)[number]

/** Droits ouverts par une offre. */
export type PlanEntitlements = {
  /** Consultations juridiques par période de 30 jours ; null = illimitées. */
  consultationsPerPeriod: number | null
  /** Bibliothèque complète des modèles d'actes (modèles `isFree = false`). */
  templateLibrary: boolean
  /** Demandes et consultations traitées en priorité dans le back-office. */
  priority: boolean
}

export type Plan = {
  id: PlanId
  name: string
  /** Prix mensuel en XOF ; null = sur devis (pas de paiement en ligne). */
  price: number | null
  description: string
  features: string[]
  highlight: boolean
  /** Rang : une offre inclut les droits des offres de rang inférieur (formalités incluses). */
  rank: number
  entitlements: PlanEntitlements
}

/** Droits sans abonnement actif. */
export const NO_PLAN_ENTITLEMENTS: PlanEntitlements = {
  consultationsPerPeriod: 0,
  templateLibrary: false,
  priority: false,
}

export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Pack Confort",
    price: 15000,
    description: "Pour les petites entreprises et indépendants souhaitant sécuriser leur secrétariat juridique de base.",
    features: [
      "Honoraires offerts sur les formalités de secrétariat juridique marquées « Incluse » (AGO, PV) ; frais légaux en sus",
      "Accès illimité à la bibliothèque de modèles d'actes",
      "1 consultation juridique incluse par période de 30 jours",
      "Rappels et suivi du calendrier des obligations fiscales",
    ],
    highlight: false,
    rank: 1,
    entitlements: { consultationsPerPeriod: 1, templateLibrary: true, priority: false },
  },
  {
    id: "pro",
    name: "Pack Sérénité Pro",
    price: 35000,
    description: "L'accompagnement complet pour PME gérant leurs formalités et modifications récurrentes.",
    features: [
      "Tout le contenu du Pack Confort",
      "Honoraires offerts sur les formalités de modification marquées « Incluse » (gérant, siège) ; frais légaux en sus",
      "Consultations juridiques illimitées",
      "Traitement prioritaire de vos demandes et consultations",
    ],
    highlight: true,
    rank: 2,
    entitlements: { consultationsPerPeriod: null, templateLibrary: true, priority: true },
  },
  {
    id: "enterprise",
    name: "Sur-Mesure / Corporate",
    price: null,
    description: "Solutions dédiées pour filiales, groupes de sociétés et structures à fort volume d'actes.",
    features: [
      "Tout le contenu du Pack Sérénité Pro",
      "Secrétariat juridique multi-sociétés",
      "Conformité APDP & protection des données",
      "Audits juridiques approfondis, définis au devis",
    ],
    highlight: false,
    rank: 3,
    entitlements: { consultationsPerPeriod: null, templateLibrary: true, priority: true },
  },
]

export const PAYABLE_PLAN_IDS = ["starter", "pro"] as const

/** Offres dont les demandes sont prioritaires dans le back-office. */
export const PRIORITY_PLAN_IDS: PlanId[] = PLANS.filter((p) => p.entitlements.priority).map((p) => p.id)

export function getPlan(id: string) {
  return PLANS.find((p) => p.id === id)
}

export function planName(id: string) {
  return getPlan(id)?.name ?? id
}

export function isPlanId(id: unknown): id is PlanId {
  return typeof id === "string" && (PLAN_IDS as readonly string[]).includes(id)
}

export function planEntitlements(id: string | null | undefined): PlanEntitlements {
  return (id ? getPlan(id)?.entitlements : undefined) ?? NO_PLAN_ENTITLEMENTS
}

/**
 * Une formule incluse « à partir de » `includedFrom` l'est-elle pour l'offre `plan` ?
 * Les offres supérieures incluent les formalités des offres inférieures.
 */
export function planIncludes(plan: string | null | undefined, includedFrom: string | null | undefined): boolean {
  if (!plan || !includedFrom) return false
  const p = getPlan(plan)
  const from = getPlan(includedFrom)
  return Boolean(p && from && p.rank >= from.rank)
}

/** La meilleure offre parmi plusieurs (rang le plus élevé). */
export function bestPlan<T extends { plan: string }>(subs: T[]): T | null {
  let best: T | null = null
  for (const s of subs) {
    const rank = getPlan(s.plan)?.rank ?? 0
    if (rank > 0 && (!best || rank > (getPlan(best.plan)?.rank ?? 0))) best = s
  }
  return best
}

export function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000)
}

/**
 * Période de 30 jours en cours d'un abonnement, comptée depuis sa date de début
 * (les renouvellements prolongent l'échéance sans changer la date de début).
 */
export function currentPeriod(startDate: Date, now: Date = new Date()): { start: Date; end: Date } {
  const periodMs = SUBSCRIPTION_PERIOD_DAYS * 24 * 60 * 60 * 1000
  const elapsed = Math.max(0, now.getTime() - startDate.getTime())
  const index = Math.floor(elapsed / periodMs)
  const start = new Date(startDate.getTime() + index * periodMs)
  return { start, end: new Date(start.getTime() + periodMs) }
}
