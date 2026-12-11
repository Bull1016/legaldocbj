import { z } from "zod"

/**
 * Contenu éditorial d'une page démarche (lot F2) : promesse, délai, « Ce qui est inclus »,
 * déroulé en étapes, FAQ et balises de référencement. Pur, partagé entre le back-office
 * (formulaire), la server action (validation) et la page publique.
 */

export type ServiceStepContent = { title: string; text: string }
export type ServiceFaqItem = { question: string; answer: string }

export const SERVICE_CONTENT_LIMITS = {
  tagline: 200,
  delayLabel: 100,
  includes: 20,
  includeLength: 200,
  steps: 10,
  stepTitle: 120,
  stepText: 600,
  faq: 20,
  question: 200,
  answer: 1500,
  // Recommandations courantes des moteurs : ~60 et ~160 caractères affichés.
  seoTitle: 70,
  seoDescription: 170,
} as const

const L = SERVICE_CONTENT_LIMITS

/** Texte facultatif : vide → null. */
const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null)

export const serviceContentSchema = z.object({
  tagline: optionalText(L.tagline, `Promesse trop longue (${L.tagline} caractères au plus)`),
  delayLabel: optionalText(L.delayLabel, `Délai trop long (${L.delayLabel} caractères au plus)`),
  includes: z
    .array(z.string().trim().max(L.includeLength, `Un élément inclus dépasse ${L.includeLength} caractères`))
    .max(L.includes, `${L.includes} éléments inclus au plus`)
    .transform((items) => items.filter((item) => item !== "")),
  steps: z
    .array(
      z.object({
        title: z.string().trim().min(1, "Chaque étape doit avoir un titre").max(L.stepTitle, "Titre d'étape trop long"),
        text: z.string().trim().max(L.stepText, "Description d'étape trop longue"),
      })
    )
    .max(L.steps, `${L.steps} étapes au plus`),
  faq: z
    .array(
      z.object({
        question: z.string().trim().min(1, "Chaque question doit être renseignée").max(L.question, "Question trop longue"),
        answer: z.string().trim().min(1, "Chaque question doit avoir une réponse").max(L.answer, "Réponse trop longue"),
      })
    )
    .max(L.faq, `${L.faq} questions au plus`),
  seoTitle: optionalText(L.seoTitle, `Titre de référencement trop long (${L.seoTitle} caractères au plus)`),
  seoDescription: optionalText(
    L.seoDescription,
    `Description de référencement trop longue (${L.seoDescription} caractères au plus)`
  ),
  sortOrder: z.number({ error: "Ordre invalide" }).int("Ordre invalide").min(0).max(10_000),
})

export type ServiceContentInput = z.input<typeof serviceContentSchema>
export type ServiceContent = z.output<typeof serviceContentSchema>

type ServiceSeoSource = {
  name: string
  description: string | null
  tagline?: string | null
  seoTitle?: string | null
  seoDescription?: string | null
}

/** Coupe un texte à `max` caractères sur un mot, avec une ellipse. */
export function truncateText(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim()
  if (clean.length <= max) return clean
  const cut = clean.slice(0, max - 1)
  const lastSpace = cut.lastIndexOf(" ")
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).replace(/[\s,;:.]+$/, "")}…`
}

/** Titre de la page (sans le suffixe « — LegalDoc BJ », ajouté par le gabarit du layout). */
export function serviceMetaTitle(service: ServiceSeoSource): string {
  return service.seoTitle?.trim() || service.name
}

/** Description de la page : saisie dédiée, sinon promesse, sinon description, coupée. */
export function serviceMetaDescription(service: ServiceSeoSource): string | undefined {
  const source = service.seoDescription?.trim() || service.tagline?.trim() || service.description?.trim()
  return source ? truncateText(source, L.seoDescription) : undefined
}
