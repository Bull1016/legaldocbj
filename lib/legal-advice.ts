export const LEGAL_ADVICE_CATEGORIES = [
  "Droit des Sociétés / OHADA",
  "Fiscalité & Impôts",
  "Droit du Travail & CNSS",
  "Rédaction de Contrats",
  "Propriété Intellectuelle (OAPI)",
] as const

export const LEGAL_ADVICE_STATUSES = ["pending", "assigned", "answered", "closed"] as const
export type LegalAdviceStatus = (typeof LEGAL_ADVICE_STATUSES)[number]

export const LEGAL_ADVICE_STATUS_LABELS: Record<LegalAdviceStatus, string> = {
  pending: "En attente",
  assigned: "Prise en charge",
  answered: "Répondue",
  closed: "Clôturée",
}

export const LEGAL_ADVICE_STATUS_STYLES: Record<LegalAdviceStatus, string> = {
  pending: "bg-secondary text-secondary-foreground",
  assigned: "bg-accent text-accent-foreground",
  answered: "bg-success/15 text-success",
  closed: "bg-muted text-muted-foreground",
}

export function legalAdviceStatusLabel(status: string) {
  return LEGAL_ADVICE_STATUS_LABELS[status as LegalAdviceStatus] ?? status
}

export function legalAdviceStatusStyle(status: string) {
  return LEGAL_ADVICE_STATUS_STYLES[status as LegalAdviceStatus] ?? "bg-muted text-muted-foreground"
}
