export const AUDIT_ACTION_LABELS: Record<string, string> = {
  REQUEST_STATUS_CHANGED: "Statut de demande modifié",
  REQUEST_ASSIGNED: "Demande assignée",
  USER_ROLE_CHANGED: "Rôle modifié",
  DOCUMENT_TYPE_CREATED: "Démarche créée",
  DOCUMENT_TYPE_UPDATED: "Démarche modifiée",
  DOCUMENT_FIELDS_UPDATED: "Champs de démarche modifiés",
  DOCUMENT_ACCESSED: "Pièce consultée",
  PAYMENT_APPROVED: "Paiement validé",
  PAYMENT_INITIALIZATION_EXPIRED: "Paiement abandonné (expiré)",
}

export function auditActionLabel(action: string) {
  return AUDIT_ACTION_LABELS[action] ?? action
}
