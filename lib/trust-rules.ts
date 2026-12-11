import { z } from "zod"
import { publicIdSchema } from "@/lib/public-id"

/**
 * Preuves de confiance (lot F3) : témoignages réels avec consentement, équipe et indicateurs
 * calculés en base. Pur : schémas des formulaires du back-office et règles d'affichage.
 */

/** En dessous de ce nombre de dossiers terminés, les indicateurs ne s'affichent pas. */
export const TRUST_STATS_MIN_SAMPLE = 10

const optionalText = (max: number, message: string) =>
  z
    .string()
    .trim()
    .max(max, message)
    .nullable()
    .optional()
    .transform((v) => (v ? v : null))

export const testimonialInputSchema = z.object({
  id: publicIdSchema.nullable().optional(),
  authorName: z.string().trim().min(1, "Le nom de l'auteur est obligatoire").max(120, "Nom trop long"),
  authorDetail: optionalText(160, "Qualité trop longue"),
  content: z.string().trim().min(10, "Le témoignage est trop court").max(1000, "Le témoignage dépasse 1 000 caractères"),
  documentTypeId: publicIdSchema.nullable().optional(),
  // Date du consentement écrit (AAAA-MM-JJ), jamais dans le futur.
  consentAt: z
    .string({ error: "Date du consentement obligatoire" })
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date du consentement invalide")
    .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), "Date du consentement invalide")
    .refine((v) => Date.parse(`${v}T00:00:00Z`) <= Date.now(), "La date du consentement ne peut pas être future"),
  consentProof: z
    .string()
    .trim()
    .min(5, "Indiquez la preuve du consentement (e-mail, formulaire signé…)")
    .max(300, "Preuve du consentement trop longue"),
  published: z.boolean(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
})
export type TestimonialInput = z.input<typeof testimonialInputSchema>

export const teamMemberInputSchema = z.object({
  id: publicIdSchema.nullable().optional(),
  name: z.string().trim().min(1, "Le nom est obligatoire").max(120, "Nom trop long"),
  title: z.string().trim().min(1, "La fonction est obligatoire").max(160, "Fonction trop longue"),
  credentials: optionalText(300, "Titres trop longs"),
  bio: optionalText(1500, "Présentation trop longue"),
  published: z.boolean(),
  sortOrder: z.number().int().min(0).max(10_000).default(0),
})
export type TeamMemberInput = z.input<typeof teamMemberInputSchema>

export type TrustStatsRaw = {
  /** Dossiers terminés (statut `completed`). */
  completedCount: number
  /** Délai moyen, en jours, entre le dossier complet (soumis) et sa clôture ; null sans mesure. */
  averageDays: number | null
  /** Dossiers terminés pour lesquels le délai a pu être mesuré. */
  measuredCount: number
}

export type TrustStatsDisplay = { completedCount: number | null; averageDelayLabel: string | null }

/**
 * Indicateurs affichables : jamais en dessous de `TRUST_STATS_MIN_SAMPLE` dossiers (un chiffre
 * trop faible ou mesuré sur trop peu de dossiers n'est pas une preuve). Délai arrondi au jour supérieur.
 */
export function presentTrustStats(raw: TrustStatsRaw, minSample = TRUST_STATS_MIN_SAMPLE): TrustStatsDisplay {
  const completedCount = raw.completedCount >= minSample ? raw.completedCount : null
  let averageDelayLabel: string | null = null
  if (raw.averageDays !== null && raw.measuredCount >= minSample && raw.averageDays >= 0) {
    const days = Math.max(1, Math.ceil(raw.averageDays))
    averageDelayLabel = `${days} jour${days > 1 ? "s" : ""}`
  }
  return { completedCount, averageDelayLabel }
}
