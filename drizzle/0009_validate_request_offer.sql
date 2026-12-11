-- Validation séparée des contraintes ajoutées en NOT VALID par 0008 (formules, lot D).
ALTER TABLE "request" VALIDATE CONSTRAINT "request_offerId_document_offer_id_fk";--> statement-breakpoint
ALTER TABLE "request" VALIDATE CONSTRAINT "request_amounts_check";
