import { describe, expect, it } from "vitest"

import { splitTaxExcluding } from "@/lib/invoice-format"
import { checkOffers, offersPayloadSchema, type OfferInput, type OptionInput } from "@/lib/offer-rules"
import {
  compatibleOptionKeys,
  computePricing,
  defaultSelection,
  hasPricingChoice,
  offerTotal,
  pricingKeyFromLabel,
  selectionFromSnapshot,
  startingPrice,
  type PricingCatalog,
} from "@/lib/pricing"

const catalog: PricingCatalog = {
  offers: [
    { key: "essentiel", name: "Essentiel", description: null, price: 35000, features: [], delayLabel: null, highlight: false, fees: [{ label: "APIEx", amount: 17000, payee: "APIEx" }] },
    { key: "standard", name: "Standard", description: null, price: 50000, features: [], delayLabel: null, highlight: true, fees: [{ label: "APIEx", amount: 17000, payee: "APIEx" }] },
    { key: "express", name: "Express", description: null, price: 75000, features: [], delayLabel: null, highlight: false, fees: [] },
  ],
  options: [
    { key: "domiciliation", name: "Domiciliation", description: null, price: 30000, offerKeys: [] },
    { key: "annonce", name: "Annonce légale", description: null, price: 15000, offerKeys: ["essentiel", "standard"] },
  ],
}

describe("computePricing", () => {
  it("additionne honoraires, options et frais légaux", () => {
    const result = computePricing(catalog, { offerKey: "standard", optionKeys: ["annonce", "domiciliation"] })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.pricing).toMatchObject({ servicesAmount: 50000, optionsAmount: 45000, feesAmount: 17000, totalAmount: 112000 })
    // Options dans l'ordre du catalogue, quel que soit l'ordre envoyé.
    expect(result.pricing.snapshot.options.map((o) => o.key)).toEqual(["domiciliation", "annonce"])
    expect(result.pricing.snapshot.fees).toEqual([{ label: "APIEx", amount: 17000, payee: "APIEx" }])
  })

  it("refuse une formule inconnue, une option inconnue, incompatible ou en double", () => {
    expect(computePricing(catalog, { offerKey: "premium", optionKeys: [] }).ok).toBe(false)
    expect(computePricing(catalog, { offerKey: "standard", optionKeys: ["inconnue"] }).ok).toBe(false)
    const incompatible = computePricing(catalog, { offerKey: "express", optionKeys: ["annonce"] })
    expect(incompatible).toEqual({ ok: false, error: expect.stringContaining("Annonce légale") })
    expect(computePricing(catalog, { offerKey: "standard", optionKeys: ["annonce", "annonce"] }).ok).toBe(false)
  })
})

describe("sélection", () => {
  it("formule par défaut : celle mise en avant, sinon la première", () => {
    expect(defaultSelection(catalog)).toEqual({ offerKey: "standard", optionKeys: [] })
    expect(defaultSelection({ offers: catalog.offers.map((o) => ({ ...o, highlight: false })), options: [] })?.offerKey).toBe("essentiel")
    expect(defaultSelection({ offers: [], options: [] })).toBeNull()
  })

  it("retire les options incompatibles au changement de formule", () => {
    expect(compatibleOptionKeys(catalog, "express", ["annonce", "domiciliation"])).toEqual(["domiciliation"])
  })

  it("écran « Formule » seulement s'il y a un choix", () => {
    expect(hasPricingChoice(catalog)).toBe(true)
    expect(hasPricingChoice({ offers: [catalog.offers[0]], options: [] })).toBe(false)
    expect(hasPricingChoice({ offers: [catalog.offers[0]], options: [catalog.options[0]] })).toBe(true)
  })

  it("relit la sélection d'un montant figé", () => {
    const result = computePricing(catalog, { offerKey: "essentiel", optionKeys: ["annonce"] })
    expect(result.ok && selectionFromSnapshot(result.pricing.snapshot)).toEqual({ offerKey: "essentiel", optionKeys: ["annonce"] })
    expect(selectionFromSnapshot(null)).toBeNull()
  })

  it("prix d'appel : formule la moins chère, frais légaux compris", () => {
    expect(offerTotal(catalog.offers[0])).toBe(52000)
    expect(startingPrice(catalog)).toBe(52000)
    expect(startingPrice({ offers: [] })).toBeNull()
  })

  it("dérive une clé d'un libellé", () => {
    expect(pricingKeyFromLabel("Traitement Express !")).toBe("traitement_express")
    expect(pricingKeyFromLabel("Éléments créés")).toBe("elements_crees")
  })
})

describe("règles du back-office", () => {
  const offer = (values: Partial<OfferInput> = {}): OfferInput => ({
    key: "standard",
    name: "Standard",
    description: null,
    price: 1000,
    features: [],
    delayLabel: null,
    highlight: false,
    active: true,
    includedFromPlan: null,
    fees: [],
    ...values,
  })
  const option = (values: Partial<OptionInput> = {}): OptionInput => ({
    key: "express",
    name: "Express",
    description: null,
    price: 500,
    offerKeys: [],
    active: true,
    ...values,
  })

  it("accepte un ensemble cohérent", () => {
    expect(checkOffers([offer(), offer({ key: "express", highlight: true })], [option({ offerKeys: ["standard"] })])).toBeNull()
  })

  it("refuse un ensemble incohérent", () => {
    expect(checkOffers([], [])).toMatch(/au moins une formule/)
    expect(checkOffers([offer({ active: false })], [])).toMatch(/active/)
    expect(checkOffers([offer(), offer()], [])).toMatch(/même clé/)
    expect(checkOffers([offer({ highlight: true }), offer({ key: "b", highlight: true })], [])).toMatch(/Une seule/)
    expect(checkOffers([offer()], [option(), option()])).toMatch(/même clé/)
    expect(checkOffers([offer()], [option({ offerKeys: ["premium"] })])).toMatch(/formule inconnue/)
  })

  it("valide les montants et les clés", () => {
    const base = { offers: [offer()], options: [] }
    expect(offersPayloadSchema.safeParse(base).success).toBe(true)
    expect(offersPayloadSchema.safeParse({ ...base, offers: [offer({ price: -1 })] }).success).toBe(false)
    expect(offersPayloadSchema.safeParse({ ...base, offers: [offer({ price: 12.5 })] }).success).toBe(false)
    expect(offersPayloadSchema.safeParse({ ...base, offers: [offer({ key: "Pas Valide" })] }).success).toBe(false)
    expect(
      offersPayloadSchema.safeParse({ ...base, offers: [offer({ fees: [{ label: "Greffe", amount: Number.NaN, payee: null }] })] }).success
    ).toBe(false)
  })
})

describe("splitTaxExcluding", () => {
  it("n'extrait la TVA que des honoraires et options, pas des frais légaux", () => {
    // 11 800 TTC d'honoraires + 17 000 de frais légaux.
    expect(splitTaxExcluding(28800, 17000, 18)).toEqual({ subtotal: 27000, taxAmount: 1800 })
    expect(splitTaxExcluding(28800, 17000, 0)).toEqual({ subtotal: 28800, taxAmount: 0 })
    // Frais supérieurs au total (incohérent) : aucune taxe négative.
    expect(splitTaxExcluding(1000, 5000, 18)).toEqual({ subtotal: 1000, taxAmount: 0 })
  })
})
