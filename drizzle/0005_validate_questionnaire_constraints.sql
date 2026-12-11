-- Validation séparée des contraintes ajoutées en NOT VALID par 0004 (pas de verrou long à l'ajout).
ALTER TABLE "document_field" VALIDATE CONSTRAINT "document_field_stepId_document_step_id_fk";--> statement-breakpoint
ALTER TABLE "document_field" VALIDATE CONSTRAINT "document_field_groupId_document_field_group_id_fk";--> statement-breakpoint
ALTER TABLE "document_field" VALIDATE CONSTRAINT "document_field_phase_check";--> statement-breakpoint
ALTER TABLE "document_field" VALIDATE CONSTRAINT "document_field_type_check";--> statement-breakpoint
ALTER TABLE "request_value" VALIDATE CONSTRAINT "request_value_item_index_check";
