-- Validation séparée de la contrainte ajoutée en NOT VALID par 0012 (abonnements, lot G).
ALTER TABLE "document_offer" VALIDATE CONSTRAINT "document_offer_included_from_plan_check";
