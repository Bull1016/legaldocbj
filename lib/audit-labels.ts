export const AUDIT_ACTION_LABELS: Record<string, string> = {
  REQUEST_STATUS_CHANGED: "Statut de demande modifié",
  REQUEST_ASSIGNED: "Demande assignée",
  USER_ROLE_CHANGED: "Rôle modifié",
  DOCUMENT_TYPE_CREATED: "Démarche créée",
  DOCUMENT_TYPE_UPDATED: "Démarche modifiée",
  DOCUMENT_FIELDS_UPDATED: "Champs de démarche modifiés",
  DOCUMENT_ACCESSED: "Pièce consultée",
  DELIVERABLE_ADDED: "Document final déposé",
  DELIVERABLE_ARCHIVED: "Document final retiré",
  DELIVERABLE_ACCESSED: "Document final téléchargé",
  PAYMENT_APPROVED: "Paiement validé",
  INVOICE_ACCESSED: "Reçu téléchargé",
  PAYMENT_INITIALIZATION_EXPIRED: "Paiement abandonné (expiré)",
  PAYMENT_CANCELED_PRICE_CHANGED: "Paiement annulé (prix modifié)",
  LEGAL_ADVICE_ASSIGNED: "Question juridique assignée",
  LEGAL_ADVICE_ANSWERED: "Question juridique répondue",
  LEGAL_ADVICE_CLOSED: "Question juridique clôturée",
  SUBSCRIPTION_CANCELED: "Abonnement résilié",
  SUBSCRIPTIONS_DAILY_JOB: "Tâche quotidienne (abonnements, obligations)",
  DATA_RETENTION_COMPLETED: "Tâche de conservation",
  LEGAL_TEMPLATE_SAVED: "Modèle juridique enregistré",
  RESOURCE_ARTICLE_SAVED: "Article enregistré",
  RESOURCE_ARTICLE_ARCHIVED: "Article supprimé (archivé)",
  CATEGORY_CREATED: "Catégorie créée",
  ACCOUNT_DATA_EXPORTED: "Données du compte exportées",
  ACCOUNT_DELETION_REQUESTED: "Suppression de compte demandée",
  ACCOUNT_DELETED: "Compte supprimé (anonymisé)",
}

export function auditActionLabel(action: string) {
  return AUDIT_ACTION_LABELS[action] ?? action
}
