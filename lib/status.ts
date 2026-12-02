export type RequestStatus =
  | "draft"
  | "submitted"
  | "in_review"
  | "need_info"
  | "completed"
  | "rejected"

export const REQUEST_STATUSES: RequestStatus[] = [
  "draft",
  "submitted",
  "in_review",
  "need_info",
  "completed",
  "rejected",
]

export const STATUS_LABELS: Record<RequestStatus, string> = {
  draft: "Brouillon",
  submitted: "Soumise",
  in_review: "En traitement",
  need_info: "Infos requises",
  completed: "Terminée",
  rejected: "Rejetée",
}

// Tailwind classes keyed by status for badges (semantic tokens only).
export const STATUS_STYLES: Record<RequestStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  submitted: "bg-secondary text-secondary-foreground",
  in_review: "bg-accent text-accent-foreground",
  need_info: "bg-warning/15 text-warning",
  completed: "bg-success/15 text-success",
  rejected: "bg-destructive/15 text-destructive",
}

/**
 * Transitions autorisées au personnel. Le client, lui, ne fait que
 * draft → submitted et need_info → submitted (voir submitRequest).
 * completed et rejected sont des états finaux.
 */
export const STAFF_STATUS_TRANSITIONS: Record<RequestStatus, RequestStatus[]> = {
  draft: [],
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
  { value: "date", label: "Date" },
  { value: "number", label: "Nombre" },
  { value: "select", label: "Liste déroulante" },
  { value: "file", label: "Fichier / pièce jointe" },
] as const

export type FieldType = (typeof FIELD_TYPES)[number]["value"]
export const FIELD_TYPE_VALUES = FIELD_TYPES.map((t) => t.value) as [FieldType, ...FieldType[]]

export function formatPrice(price: number): string {
  if (!price) return "Gratuit"
  return new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: "XOF",
  }).format(price)
}
