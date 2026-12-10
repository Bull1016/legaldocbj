import type { ServiceFaqItem } from "@/lib/service-content"

/**
 * Référencement (lot F4) : URL absolues et données structurées JSON-LD (schema.org).
 * Pur : utilisable dans les pages, le sitemap et les tests.
 */

export const SITE_NAME = "LegalDoc BJ"
export const SITE_DESCRIPTION =
  "Créez, modifiez et gérez votre entreprise au Bénin en ligne, avec des juristes : statuts, RCCM, IFU, modifications, dissolution, marques, et vos démarches personnelles."

/** URL publique du site (sans barre finale) ; `NEXT_PUBLIC_APP_URL`, sinon localhost. */
export function siteUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim() || "http://localhost:3000"
  return raw.replace(/\/+$/, "")
}

export function absoluteUrl(path = "/"): string {
  return `${siteUrl()}${path.startsWith("/") ? path : `/${path}`}`
}

type JsonLd = Record<string, unknown>

/**
 * Sérialise des données JSON-LD pour une balise `<script type="application/ld+json">`.
 * Les caractères qui permettraient de sortir du script (`<`, `>`, `&`) et les séparateurs
 * U+2028/U+2029 sont échappés en `\uXXXX` : le JSON reste identique pour un analyseur.
 */
export function serializeJsonLd(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/[<>&\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)
}

export function organizationJsonLd(): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": `${siteUrl()}/#organization`,
    name: SITE_NAME,
    url: siteUrl(),
    logo: absoluteUrl("/compliant.svg"),
    description: SITE_DESCRIPTION,
    areaServed: { "@type": "Country", name: "Bénin" },
  }
}

type ServiceOfferSource = { name: string; total: number }

export function serviceJsonLd(service: {
  name: string
  slug: string
  description: string | null
  category: string | null
  offers: ServiceOfferSource[]
}): JsonLd {
  const url = absoluteUrl(`/services/${service.slug}`)
  const offers = service.offers.map((offer) => ({
    "@type": "Offer",
    name: offer.name,
    price: offer.total,
    priceCurrency: "XOF",
    url,
  }))
  return {
    "@context": "https://schema.org",
    "@type": "Service",
    name: service.name,
    ...(service.description ? { description: service.description } : {}),
    ...(service.category ? { serviceType: service.category } : {}),
    url,
    provider: { "@id": `${siteUrl()}/#organization`, "@type": "Organization", name: SITE_NAME, url: siteUrl() },
    areaServed: { "@type": "Country", name: "Bénin" },
    ...(offers.length > 0 ? { offers } : {}),
  }
}

/** `FAQPage` ; `null` sans question (Google refuse une FAQ vide). */
export function faqJsonLd(faq: ServiceFaqItem[]): JsonLd | null {
  if (faq.length === 0) return null
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: faq.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answer },
    })),
  }
}

export function articleJsonLd(article: {
  title: string
  slug: string
  summary: string | null
  createdAt: Date
  updatedAt: Date
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    ...(article.summary ? { description: article.summary } : {}),
    datePublished: article.createdAt.toISOString(),
    dateModified: article.updatedAt.toISOString(),
    mainEntityOfPage: absoluteUrl(`/ressources/${article.slug}`),
    author: { "@type": "Organization", name: SITE_NAME, url: siteUrl() },
    publisher: { "@id": `${siteUrl()}/#organization`, "@type": "Organization", name: SITE_NAME },
    inLanguage: "fr",
  }
}
