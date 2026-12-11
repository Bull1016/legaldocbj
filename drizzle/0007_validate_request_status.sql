-- Validation séparée de la contrainte de statut ajoutée en NOT VALID par 0006 (statut awaiting_documents).
ALTER TABLE "request" VALIDATE CONSTRAINT "request_status_check";
