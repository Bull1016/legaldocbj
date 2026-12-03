export const LEGAL_FORMS = ["Établissement", "SUARL", "SARL", "SAS", "SA", "GIE"] as const
export const COMPANY_STATUSES = ["in_creation", "active", "dissolved"] as const
export const COMPANY_STATUS_LABELS: Record<(typeof COMPANY_STATUSES)[number], string> = {
  in_creation: "En cours de création",
  active: "Immatriculée",
  dissolved: "Dissoute",
}
export const OBLIGATION_CATEGORIES = ["Fiscale", "Sociale", "Juridique"] as const

export function companyStatusLabel(status: string) {
  return COMPANY_STATUS_LABELS[status as (typeof COMPANY_STATUSES)[number]] ?? status
}
