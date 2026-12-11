// Formules, options et frais légaux d'une démarche (lot D). Pur, partagé client / serveur :
// le récapitulatif du client et le calcul du serveur utilisent les mêmes fonctions.
// Le montant payé est toujours recalculé côté serveur à partir du catalogue en base.

import { getPlan, planIncludes } from "@/lib/plans"

/** Frais légaux d'une formule (débours reversés : APIEx, greffe, notaire…), décision D3/D4. */
export type OfferFee = { label: string; amount: number; payee: string | null }

export type OfferDef = {
  key: string
  name: string
  description: string | null
  /** Honoraires de LegalDoc BJ (XOF). */
  price: number
  features: string[]
  delayLabel: string | null
  highlight: boolean
  fees: OfferFee[]
  /** Formule incluse dans les abonnements à partir de cette offre (lot G) ; null = jamais. */
  includedFromPlan?: string | null
  /**
   * Renseigné par `applyPlanToCatalog` quand l'abonnement du client inclut la formule :
   * honoraires offerts (`price` = 0), frais légaux toujours dus.
   */
  includedBy?: IncludedBy | null
}

/** Formule incluse dans l'abonnement du client : honoraires catalogue offerts. */
export type IncludedBy = { plan: string; planName: string; listPrice: number }

export type OptionDef = {
  key: string
  name: string
  description: string | null
  price: number
  /** Formules compatibles ; vide = toutes. */
  offerKeys: string[]
}

/** Formules et options actives d'une démarche, dans l'ordre d'affichage. */
export type PricingCatalog = { offers: OfferDef[]; options: OptionDef[] }

export type PricingSelection = { offerKey: string; optionKeys: string[] }

/** Détail figé sur la demande au moment du choix (et repris par le reçu). */
export type PricingSnapshot = {
  /** `price` : honoraires facturés (0 si la formule est incluse dans l'abonnement). */
  offer: { key: string; name: string; price: number; includedBy?: IncludedBy }
  options: { key: string; name: string; price: number }[]
  fees: OfferFee[]
}

export type PricingResult = {
  snapshot: PricingSnapshot
  servicesAmount: number
  optionsAmount: number
  feesAmount: number
  totalAmount: number
}

/** Nombre maximal de formules, d'options et de frais par formule. */
export const MAX_OFFERS = 6
export const MAX_OPTIONS = 20
export const MAX_FEES_PER_OFFER = 10
export const MAX_PRICE = 100_000_000

export function feesTotal(fees: OfferFee[]): number {
  return fees.reduce((sum, f) => sum + f.amount, 0)
}

/** Prix tout compris d'une formule, sans option (honoraires + frais légaux). */
export function offerTotal(offer: OfferDef): number {
  return offer.price + feesTotal(offer.fees)
}

/** Prix d'appel d'une démarche : la formule la moins chère, frais légaux compris. */
export function startingPrice(catalog: Pick<PricingCatalog, "offers">): number | null {
  if (catalog.offers.length === 0) return null
  return Math.min(...catalog.offers.map(offerTotal))
}

export function isOptionAvailable(option: OptionDef, offerKey: string): boolean {
  return option.offerKeys.length === 0 || option.offerKeys.includes(offerKey)
}

/**
 * Catalogue vu par un client abonné à `plan` (lot G) : les formules incluses dans son offre
 * ont des honoraires à 0 et portent `includedBy` ; frais légaux et options restent dus.
 * À appliquer côté serveur (pages et `applyRequestPricing`), jamais sur la foi du client.
 */
export function applyPlanToCatalog<C extends PricingCatalog>(catalog: C, plan: string | null | undefined): C {
  const planDef = plan ? getPlan(plan) : undefined
  if (!planDef) return catalog
  return {
    ...catalog,
    offers: catalog.offers.map((o) =>
      planIncludes(planDef.id, o.includedFromPlan) && !o.includedBy
        ? { ...o, price: 0, includedBy: { plan: planDef.id, planName: planDef.name, listPrice: o.price } }
        : o
    ),
  }
}

/** Formule proposée par défaut : celle mise en avant, sinon la première. */
export function defaultSelection(catalog: PricingCatalog): PricingSelection | null {
  const offer = catalog.offers.find((o) => o.highlight) ?? catalog.offers[0]
  return offer ? { offerKey: offer.key, optionKeys: [] } : null
}

/**
 * Le client a-t-il un vrai choix à faire ? Sinon l'écran « Formule » est sauté
 * (formule unique, sans option).
 */
export function hasPricingChoice(catalog: PricingCatalog): boolean {
  return catalog.offers.length > 1 || catalog.options.length > 0
}

/** Retire les options devenues incompatibles (changement de formule côté client). */
export function compatibleOptionKeys(catalog: PricingCatalog, offerKey: string, optionKeys: string[]): string[] {
  return optionKeys.filter((k) => {
    const option = catalog.options.find((o) => o.key === k)
    return option !== undefined && isOptionAvailable(option, offerKey)
  })
}

/**
 * Calcule le montant d'une sélection. Refuse une formule inconnue ou inactive, une option
 * inconnue, incompatible ou en double : jamais d'ajustement silencieux côté serveur.
 */
export function computePricing(
  catalog: PricingCatalog,
  selection: PricingSelection
): { ok: true; pricing: PricingResult } | { ok: false; error: string } {
  const offer = catalog.offers.find((o) => o.key === selection.offerKey)
  if (!offer) return { ok: false, error: "La formule choisie n'est pas disponible" }

  if (new Set(selection.optionKeys).size !== selection.optionKeys.length) {
    return { ok: false, error: "Option en double" }
  }
  const options: OptionDef[] = []
  for (const key of selection.optionKeys) {
    const option = catalog.options.find((o) => o.key === key)
    if (!option) return { ok: false, error: "Une option choisie n'est pas disponible" }
    if (!isOptionAvailable(option, offer.key)) {
      return { ok: false, error: `L'option « ${option.name} » n'est pas proposée avec la formule ${offer.name}` }
    }
    options.push(option)
  }
  // Ordre du catalogue, quel que soit l'ordre envoyé.
  options.sort((a, b) => catalog.options.indexOf(a) - catalog.options.indexOf(b))

  const servicesAmount = offer.price
  const optionsAmount = options.reduce((sum, o) => sum + o.price, 0)
  const feesAmount = feesTotal(offer.fees)
  return {
    ok: true,
    pricing: {
      snapshot: {
        offer: {
          key: offer.key,
          name: offer.name,
          price: offer.price,
          ...(offer.includedBy ? { includedBy: offer.includedBy } : {}),
        },
        options: options.map((o) => ({ key: o.key, name: o.name, price: o.price })),
        fees: offer.fees.map((f) => ({ label: f.label, amount: f.amount, payee: f.payee })),
      },
      servicesAmount,
      optionsAmount,
      feesAmount,
      totalAmount: servicesAmount + optionsAmount + feesAmount,
    },
  }
}

/** Sélection enregistrée sur une demande (pour la reprendre ou la recalculer). */
export function selectionFromSnapshot(snapshot: PricingSnapshot | null | undefined): PricingSelection | null {
  if (!snapshot) return null
  return { offerKey: snapshot.offer.key, optionKeys: snapshot.options.map((o) => o.key) }
}

/** Clé technique dérivée d'un libellé (« Traitement express » → `traitement_express`). */
export function pricingKeyFromLabel(label: string): string {
  return (
    label
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40) || "formule"
  )
}

export const PRICING_KEY_PATTERN = /^[a-z0-9]+(?:_[a-z0-9]+)*$/
