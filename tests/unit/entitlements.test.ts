import { describe, expect, it } from "vitest"

import { requestInvoiceLines } from "@/lib/invoices"
import {
  NO_PLAN_ENTITLEMENTS,
  PLANS,
  PRIORITY_PLAN_IDS,
  bestPlan,
  currentPeriod,
  planEntitlements,
  planIncludes,
} from "@/lib/plans"
import { applyPlanToCatalog, computePricing, startingPrice, type PricingCatalog } from "@/lib/pricing"

const catalog: PricingCatalog = {
  offers: [
    {
      key: "modif",
      name: "Modification",
      description: null,
      price: 40000,
      features: [],
      delayLabel: null,
      highlight: true,
      includedFromPlan: "pro",
      fees: [{ label: "Greffe", amount: 15000, payee: "Greffe" }],
    },
    { key: "express", name: "Express", description: null, price: 60000, features: [], delayLabel: null, highlight: false, fees: [] },
  ],
  options: [{ key: "annonce", name: "Annonce légale", description: null, price: 10000, offerKeys: [] }],
}

describe("offres et droits (lib/plans)", () => {
  it("chaque offre affiche des promesses et déclare ses droits", () => {
    for (const plan of PLANS) {
      expect(plan.features.length).toBeGreaterThan(0)
      // Promesse retirée (D5) tant qu'elle n'est pas mesurée.
      expect(plan.features.join(" ")).not.toMatch(/4 ?h/i)
    }
    expect(planEntitlements("starter").consultationsPerPeriod).toBe(1)
    expect(planEntitlements("pro").consultationsPerPeriod).toBeNull()
    expect(planEntitlements(null)).toEqual(NO_PLAN_ENTITLEMENTS)
    expect(planEntitlements("inconnu")).toEqual(NO_PLAN_ENTITLEMENTS)
    expect(PRIORITY_PLAN_IDS).toEqual(["pro", "enterprise"])
  })

  it("une offre supérieure inclut les formalités des offres inférieures", () => {
    expect(planIncludes("pro", "starter")).toBe(true)
    expect(planIncludes("pro", "pro")).toBe(true)
    expect(planIncludes("starter", "pro")).toBe(false)
    expect(planIncludes(null, "starter")).toBe(false)
    expect(planIncludes("pro", null)).toBe(false)
  })

  it("retient la meilleure offre parmi plusieurs abonnements", () => {
    expect(bestPlan([{ plan: "starter" }, { plan: "pro" }])?.plan).toBe("pro")
    expect(bestPlan([{ plan: "inconnu" }])).toBeNull()
    expect(bestPlan([])).toBeNull()
  })

  it("découpe l'abonnement en périodes de 30 jours depuis sa date de début", () => {
    const start = new Date("2026-01-01T00:00:00Z")
    expect(currentPeriod(start, new Date("2026-01-10T00:00:00Z"))).toEqual({
      start,
      end: new Date("2026-01-31T00:00:00Z"),
    })
    expect(currentPeriod(start, new Date("2026-02-05T00:00:00Z")).start).toEqual(new Date("2026-01-31T00:00:00Z"))
  })
})

describe("formalité incluse (applyPlanToCatalog)", () => {
  it("offre les honoraires, garde frais légaux et options", () => {
    const seen = applyPlanToCatalog(catalog, "pro")
    expect(seen.offers[0]).toMatchObject({ price: 0, includedBy: { plan: "pro", listPrice: 40000 } })
    expect(seen.offers[1].price).toBe(60000)
    const result = computePricing(seen, { offerKey: "modif", optionKeys: ["annonce"] })
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.pricing).toMatchObject({ servicesAmount: 0, optionsAmount: 10000, feesAmount: 15000, totalAmount: 25000 })
    expect(result.pricing.snapshot.offer.includedBy?.planName).toBe("Pack Sérénité Pro")
    // Reçu : ligne d'honoraires à 0 mentionnant l'abonnement, total inchangé.
    const lines = requestInvoiceLines("Modification", "REF", result.pricing.snapshot)
    expect(lines[0]).toMatchObject({ kind: "service", amount: 0 })
    expect(lines[0].label).toContain("inclus dans l'abonnement")
    expect(lines.reduce((s, l) => s + l.amount, 0)).toBe(25000)
  })

  it("ne change rien sans abonnement ou avec une offre inférieure", () => {
    expect(applyPlanToCatalog(catalog, null)).toBe(catalog)
    expect(applyPlanToCatalog(catalog, "starter").offers[0].price).toBe(40000)
    expect(startingPrice(catalog)).toBe(55000)
  })

  it("ne s'applique pas deux fois", () => {
    const twice = applyPlanToCatalog(applyPlanToCatalog(catalog, "pro"), "enterprise")
    expect(twice.offers[0].includedBy?.listPrice).toBe(40000)
  })
})
