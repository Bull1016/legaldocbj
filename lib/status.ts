export type RequestStatus =
  | "draft"
  | "awaiting_documents"
  | "submitted"
  | "in_review"
  | "need_info"
  | "completed"
  | "rejected"

export const REQUEST_STATUSES: RequestStatus[] = [
  "draft",
  "awaiting_documents",
  "submitted",
  "in_review",
  "need_info",
  "completed",
  "rejected",
]

export const STATUS_LABELS: Record<RequestStatus, string> = {
  draft: "Brouillon",
  awaiting_documents: "Pièces attendues",
  submitted: "Soumise",
  in_review: "En traitement",
  need_info: "Infos requises",
  completed: "Terminée",
  rejected: "Rejetée",
}

// Tailwind classes keyed by status for badges (semantic tokens only).
export const STATUS_STYLES: Record<RequestStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  awaiting_documents: "bg-warning/15 text-warning",
  submitted: "bg-secondary text-secondary-foreground",
  in_review: "bg-accent text-accent-foreground",
  need_info: "bg-warning/15 text-warning",
  completed: "bg-success/15 text-success",
  rejected: "bg-destructive/15 text-destructive",
}

/**
 * Transitions autorisées au personnel. Le client, lui, ne fait que
 * draft → awaiting_documents | submitted (soumission ou paiement),
 * awaiting_documents → submitted (pièces déposées) et need_info → submitted.
 * Le personnel peut prendre en charge une demande dont les pièces sont arrivées
 * autrement (in_review), réclamer un complément ou la rejeter.
 * completed et rejected sont des états finaux.
 */
export const STAFF_STATUS_TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  draft: [],
  awaiting_documents: ["in_review", "need_info", "rejected"],
  submitted: ["in_review", "need_info", "rejected"],
  in_review: ["need_info", "completed", "rejected"],
  need_info: ["in_review", "rejected"],
  completed: [],
  rejected: [],
}

export function isRequestStatus(value: string): value is RequestStatus {
  return (REQUEST_STATUSES as string[]).includes(value)
}

export function canStaffTransition(from: string, to: string): boolean {
  return isRequestStatus(from) && isRequestStatus(to) && STAFF_STATUS_TRANSITIONS[from].includes(to)
}

export const PAYMENT_STATUSES = ["pending", "approved", "declined", "canceled"] as const
export const REQUEST_PAYMENT_STATUSES = ["unpaid", "pending", "paid"] as const
export const SUBSCRIPTION_STATUSES = ["pending", "active", "canceled", "expired"] as const

export const FIELD_TYPES = [
  { value: "text", label: "Texte court" },
  { value: "textarea", label: "Texte long" },
  { value: "email", label: "Adresse e-mail" },
  { value: "phone", label: "Téléphone (+229)" },
  { value: "date", label: "Date" },
  { value: "number", label: "Nombre" },
  { value: "amount", label: "Montant (FCFA)" },
  { value: "select", label: "Liste déroulante" },
  { value: "radio", label: "Choix unique (boutons)" },
  { value: "multiselect", label: "Choix multiple" },
  { value: "checkbox", label: "Case à cocher" },
  { value: "file", label: "Fichier / pièce jointe" },
] as const

/** Types dont les valeurs possibles sont listées dans `options`. */
export const OPTION_FIELD_TYPES = ["select", "radio", "multiselect"] as const

export function fieldTypeHasOptions(type: string): boolean {
  return (OPTION_FIELD_TYPES as readonly string[]).includes(type)
}

export const FIELD_PHASES = [
  { value: "questionnaire", label: "Questionnaire (avant paiement)" },
  { value: "documents", label: "Pièces (après paiement)" },
] as const
export type FieldPhase = (typeof FIELD_PHASES)[number]["value"]
export const FIELD_PHASE_VALUES = FIELD_PHASES.map((p) => p.value) as [FieldPhase, ...FieldPhase[]]

export type FieldType = (typeof FIELD_TYPES)[number]["value"]
export const FIELD_TYPE_VALUES = FIELD_TYPES.map((t) => t.value) as [FieldType, ...FieldType[]]

export function formatPrice(price: number): string {
  if (!price) return "Gratuit"
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "XOF",
  }).format(price)
}
