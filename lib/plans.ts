// Source unique des offres d'abonnement (affichage et prix facturé).

export const SUBSCRIPTION_PERIOD_DAYS = 30
export const SUBSCRIPTION_REMINDER_DAYS = 5

export type PlanId = "starter" | "pro" | "enterprise"

export type Plan = {
  id: PlanId
  name: string
  /** Prix mensuel en XOF ; null = sur devis (pas de paiement en ligne). */
  price: number | null
  description: string
  features: string[]
  highlight: boolean
}

export const PLANS: Plan[] = [
  {
    id: "starter",
    name: "Pack Confort",
    price: 15000,
    description: "Pour les petites entreprises et indépendants souhaitant sécuriser leur secrétariat juridique de base.",
    features: [
      "Secrétariat juridique annuel (Rédaction AGO/PV)",
      "Accès illimité à la bibliothèque de modèles d'actes",
      "1 consultation juridique par mois incluse",
      "Rappels et suivi du calendrier des obligations fiscales",
    ],
    highlight: false,
  },
  {
    id: "pro",
    name: "Pack Sérénité Pro",
    price: 35000,
    description: "L'accompagnement complet pour PME gérant leurs formalités et modifications récurrentes.",
    features: [
      "Tout le contenu du Pack Confort",
      "Formalités de modifications illimitées (Gérant, adresse)",
      "Consultations juridiques illimitées avec un juriste dédié",
      "Diagnostic juridique et fiscal annuel offert",
      "Support prioritaire sous 4h ouvrées",
    ],
    highlight: true,
  },
  {
    id: "enterprise",
    name: "Sur-Mesure / Corporate",
    price: null,
    description: "Solutions dédiées pour filiales, groupes de sociétés et structures à fort volume d'actes.",
    features: [
      "Secrétariat juridique multi-sociétés",
      "Conformité APDP & protection des données",
      "Audits juridiques approfondis",
      "Juriste dédié sur site ou à distance",
    ],
    highlight: false,
  },
]

export const PAYABLE_PLAN_IDS = ["starter", "pro"] as const

export function getPlan(id: string) {
  return PLANS.find((p) => p.id === id)
}

export function planName(id: string) {
  return getPlan(id)?.name ?? id
}

export function addDays(date: Date, days: number) {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000)
}
