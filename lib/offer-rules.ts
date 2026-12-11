// Formules, frais légaux et options saisis dans le back-office (lot D). Module PUR : utilisé
// par l'action d'enregistrement et par l'éditeur, testable sans base.

import { z } from "zod"
import { PLAN_IDS } from "@/lib/plans"
import { MAX_FEES_PER_OFFER, MAX_OFFERS, MAX_OPTIONS, MAX_PRICE, PRICING_KEY_PATTERN } from "@/lib/pricing"

const keySchema = z
  .string()
  .trim()
  .max(40, "Clé trop longue (40 caractères au plus)")
  .regex(PRICING_KEY_PATTERN, "Clé invalide : lettres minuscules, chiffres et _ (ex. express)")
const amountSchema = (what: string) =>
  z
    .number({ error: `${what} invalide` })
    .int(`${what} : nombre entier de francs CFA`)
    .min(0, `${what} : montant positif ou nul`)
    .max(MAX_PRICE, `${what} trop élevé`)
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullish()
    .transform((v) => v || null)

export const offerFeeSchema = z.object({
  label: z.string().trim().min(1, "Chaque frais légal doit avoir un libellé").max(120, "Libellé de frais trop long"),
  amount: amountSchema("Montant des frais"),
  payee: optionalText(80, "Bénéficiaire trop long"),
})

export const offerInputSchema = z.object({
  key: keySchema,
  name: z.string().trim().min(1, "Chaque formule doit avoir un nom").max(60, "Nom de formule trop long"),
  description: optionalText(500, "Description de formule trop longue"),
  price: amountSchema("Honoraires"),
  features: z
    .array(z.string().trim().min(1).max(160, "Point inclus trop long"))
    .max(12, "12 points inclus au plus par formule")
    .default([]),
  delayLabel: optionalText(60, "Délai trop long"),
  highlight: z.boolean().default(false),
  active: z.boolean().default(true),
  /** Lot G : honoraires offerts aux abonnés de cette offre et des offres supérieures. */
  includedFromPlan: z.enum(PLAN_IDS, { error: "Offre d'abonnement inconnue" }).nullish().transform((v) => v ?? null),
  fees: z.array(offerFeeSchema).max(MAX_FEES_PER_OFFER, `${MAX_FEES_PER_OFFER} frais légaux au plus par formule`).default([]),
})

export const optionInputSchema = z.object({
  key: keySchema,
  name: z.string().trim().min(1, "Chaque option doit avoir un nom").max(80, "Nom d'option trop long"),
  description: optionalText(300, "Description d'option trop longue"),
  price: amountSchema("Prix de l'option"),
  /** Formules compatibles (clés) ; vide = toutes. */
  offerKeys: z.array(keySchema).max(MAX_OFFERS).default([]),
  active: z.boolean().default(true),
})

export type OfferInput = z.output<typeof offerInputSchema>
export type OptionInput = z.output<typeof optionInputSchema>

/** Contrôles de cohérence de l'ensemble ; renvoie le premier problème, ou null. */
export function checkOffers(offers: OfferInput[], options: OptionInput[]): string | null {
  if (offers.length === 0) return "Une démarche doit proposer au moins une formule"
  if (offers.length > MAX_OFFERS) return `${MAX_OFFERS} formules au plus`
  if (options.length > MAX_OPTIONS) return `${MAX_OPTIONS} options au plus`
  if (!offers.some((o) => o.active)) return "Au moins une formule doit être proposée aux clients (active)"
  const offerKeys = offers.map((o) => o.key)
  if (new Set(offerKeys).size !== offerKeys.length) return "Deux formules ont la même clé"
  if (offers.filter((o) => o.highlight).length > 1) return "Une seule formule peut être mise en avant"
  const optionKeys = options.map((o) => o.key)
  if (new Set(optionKeys).size !== optionKeys.length) return "Deux options ont la même clé"
  for (const option of options) {
    const unknown = option.offerKeys.find((k) => !offerKeys.includes(k))
    if (unknown) return `L'option « ${option.name} » vise une formule inconnue (${unknown})`
  }
  return null
}

export const offersPayloadSchema = z
  .object({
    offers: z.array(offerInputSchema).max(MAX_OFFERS, `${MAX_OFFERS} formules au plus`),
    options: z.array(optionInputSchema).max(MAX_OPTIONS, `${MAX_OPTIONS} options au plus`),
  })
  .superRefine((value, ctx) => {
    const problem = checkOffers(value.offers, value.options)
    if (problem) ctx.addIssue({ code: "custom", message: problem })
  })
