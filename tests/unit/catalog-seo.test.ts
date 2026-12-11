import { afterEach, describe, expect, it } from "vitest"
import { CATALOG_SECTIONS, groupCatalog } from "@/lib/catalog"
import { faqJsonLd, serializeJsonLd, serviceJsonLd, siteUrl } from "@/lib/seo"
import { serviceContentSchema, serviceMetaDescription, serviceMetaTitle, truncateText } from "@/lib/service-content"
import { presentTrustStats, teamMemberInputSchema, testimonialInputSchema } from "@/lib/trust-rules"

const ORIGINAL_URL = process.env.NEXT_PUBLIC_APP_URL
afterEach(() => {
  process.env.NEXT_PUBLIC_APP_URL = ORIGINAL_URL
})

describe("serializeJsonLd", () => {
  it("empêche de fermer la balise script et reste du JSON équivalent", () => {
    const data = { name: "</script><script>alert(1)</script> & co", sep: "a b" }
    const out = serializeJsonLd(data)
    expect(out).not.toContain("<")
    expect(out).not.toContain(">")
    expect(out).not.toContain("&")
    expect(out).not.toContain(" ")
    expect(JSON.parse(out)).toEqual(data)
  })
})

describe("données structurées", () => {
  it("décrit une démarche avec ses formules en XOF et une URL absolue", () => {
    process.env.NEXT_PUBLIC_APP_URL = "https://legaldoc.bj/"
    expect(siteUrl()).toBe("https://legaldoc.bj")
    const ld = serviceJsonLd({
      name: "Changement de gérant",
      slug: "changement-gerant",
      description: null,
      category: "Modifier",
      offers: [{ name: "Standard", total: 95000 }],
    })
    expect(ld).toMatchObject({
      "@type": "Service",
      url: "https://legaldoc.bj/services/changement-gerant",
      serviceType: "Modifier",
      offers: [{ "@type": "Offer", price: 95000, priceCurrency: "XOF" }],
    })
    expect(ld).not.toHaveProperty("description")
  })

  it("omet une FAQ vide", () => {
    expect(faqJsonLd([])).toBeNull()
    expect(faqJsonLd([{ question: "Q ?", answer: "R." }])).toMatchObject({
      "@type": "FAQPage",
      mainEntity: [{ "@type": "Question", name: "Q ?", acceptedAnswer: { "@type": "Answer", text: "R." } }],
    })
  })
})

describe("groupCatalog", () => {
  const svc = (name: string, category: string | null, sortOrder = 0) => ({ name, category, sortOrder })

  it("suit l'ordre du plan, puis les autres catégories, puis les démarches sans catégorie", () => {
    const sections = groupCatalog([
      svc("Casier", "Particuliers"),
      svc("Divers", null),
      svc("Transfert de siège", "modifier"),
      svc("SARL", "Créer", 10),
      svc("SA", "creer", 5),
      svc("Visa", "Autres services"),
    ])
    expect(sections.map((s) => s.anchor)).toEqual(["creer", "modifier", "particuliers", "autres-services", "autres"])
    // Casse et accents ignorés ; dans une section : ordre puis nom.
    expect(sections[0].services.map((s) => s.name)).toEqual(["SA", "SARL"])
    expect(sections[0].title).toBe(CATALOG_SECTIONS[0].title)
    expect(sections.at(-1)?.title).toBe("Autres démarches")
  })

  it("ne renvoie pas de section vide", () => {
    expect(groupCatalog([])).toEqual([])
  })
})

describe("contenu d'une page démarche", () => {
  const valid = { includes: ["A", "", "  B  "], steps: [], faq: [], sortOrder: 0 }

  it("nettoie les éléments inclus vides et les textes vides", () => {
    const parsed = serviceContentSchema.parse({ ...valid, tagline: "  ", seoTitle: "" })
    expect(parsed.includes).toEqual(["A", "B"])
    expect(parsed.tagline).toBeNull()
    expect(parsed.seoTitle).toBeNull()
  })

  it("refuse les dépassements et une FAQ incomplète", () => {
    expect(serviceContentSchema.safeParse({ ...valid, seoTitle: "x".repeat(71) }).success).toBe(false)
    expect(serviceContentSchema.safeParse({ ...valid, faq: [{ question: "Q ?", answer: "" }] }).success).toBe(false)
    expect(serviceContentSchema.safeParse({ ...valid, steps: Array.from({ length: 11 }, () => ({ title: "T", text: "" })) }).success).toBe(false)
  })

  it("choisit le titre et la description de référencement", () => {
    const base = { name: "Dissolution", description: "Longue description.", tagline: null, seoTitle: null, seoDescription: null }
    expect(serviceMetaTitle(base)).toBe("Dissolution")
    expect(serviceMetaDescription(base)).toBe("Longue description.")
    expect(serviceMetaDescription({ ...base, tagline: "Promesse." })).toBe("Promesse.")
    expect(serviceMetaDescription({ ...base, seoDescription: "SEO." })).toBe("SEO.")
    expect(serviceMetaDescription({ ...base, description: null })).toBeUndefined()
  })

  it("coupe un texte trop long sur un mot", () => {
    const out = truncateText("mot ".repeat(60), 50)
    expect(out.length).toBeLessThanOrEqual(50)
    expect(out.endsWith("mot…")).toBe(true)
  })
})

describe("preuves de confiance", () => {
  it("n'affiche pas d'indicateur sur un échantillon trop faible", () => {
    expect(presentTrustStats({ completedCount: 9, measuredCount: 9, averageDays: 4 })).toEqual({
      completedCount: null,
      averageDelayLabel: null,
    })
    expect(presentTrustStats({ completedCount: 40, measuredCount: 12, averageDays: 4.2 })).toEqual({
      completedCount: 40,
      averageDelayLabel: "5 jours",
    })
    expect(presentTrustStats({ completedCount: 40, measuredCount: 5, averageDays: 0.3 }).averageDelayLabel).toBeNull()
    expect(presentTrustStats({ completedCount: 40, measuredCount: 40, averageDays: 0.3 }).averageDelayLabel).toBe("1 jour")
  })

  it("exige la trace du consentement d'un témoignage, jamais dans le futur", () => {
    const base = {
      authorName: "Awa",
      content: "Dossier traité rapidement, merci.",
      consentAt: "2026-01-15",
      consentProof: "E-mail du 15/01/2026",
      published: true,
    }
    expect(testimonialInputSchema.safeParse(base).success).toBe(true)
    expect(testimonialInputSchema.safeParse({ ...base, consentProof: "" }).success).toBe(false)
    expect(testimonialInputSchema.safeParse({ ...base, consentAt: "" }).success).toBe(false)
    expect(testimonialInputSchema.safeParse({ ...base, consentAt: "2999-01-01" }).success).toBe(false)
  })

  it("exige le nom et la fonction d'un membre de l'équipe", () => {
    expect(teamMemberInputSchema.safeParse({ name: "Koffi", title: "Juriste", published: true }).success).toBe(true)
    expect(teamMemberInputSchema.safeParse({ name: "Koffi", title: " ", published: true }).success).toBe(false)
  })
})
