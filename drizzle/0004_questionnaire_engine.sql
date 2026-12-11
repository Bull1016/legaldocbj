CREATE TABLE "document_field_group" (
	"id" serial PRIMARY KEY NOT NULL,
	"documentTypeId" integer NOT NULL,
	"stepId" integer,
	"key" text NOT NULL,
	"label" text NOT NULL,
	"itemLabel" text NOT NULL,
	"minItems" integer DEFAULT 1 NOT NULL,
	"maxItems" integer DEFAULT 10 NOT NULL,
	"visibleIf" jsonb,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "document_field_group_items_check" CHECK ("document_field_group"."minItems" >= 0 and "document_field_group"."maxItems" >= 1 and "document_field_group"."maxItems" <= 50 and "document_field_group"."minItems" <= "document_field_group"."maxItems")
);
--> statement-breakpoint
CREATE TABLE "document_step" (
	"id" serial PRIMARY KEY NOT NULL,
	"documentTypeId" integer NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "document_field" DROP CONSTRAINT "document_field_type_check";--> statement-breakpoint
ALTER TABLE "document_field" ADD COLUMN "stepId" integer;--> statement-breakpoint
ALTER TABLE "document_field" ADD COLUMN "groupId" integer;--> statement-breakpoint
ALTER TABLE "document_field" ADD COLUMN "placeholder" text;--> statement-breakpoint
ALTER TABLE "document_field" ADD COLUMN "visibleIf" jsonb;--> statement-breakpoint
ALTER TABLE "document_field" ADD COLUMN "phase" text DEFAULT 'questionnaire' NOT NULL;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "lastStepId" integer;--> statement-breakpoint
ALTER TABLE "request_value" ADD COLUMN "itemIndex" integer;--> statement-breakpoint
ALTER TABLE "document_field_group" ADD CONSTRAINT "document_field_group_documentTypeId_document_type_id_fk" FOREIGN KEY ("documentTypeId") REFERENCES "public"."document_type"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_field_group" ADD CONSTRAINT "document_field_group_stepId_document_step_id_fk" FOREIGN KEY ("stepId") REFERENCES "public"."document_step"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_step" ADD CONSTRAINT "document_step_documentTypeId_document_type_id_fk" FOREIGN KEY ("documentTypeId") REFERENCES "public"."document_type"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_field_group_document_type_id_idx" ON "document_field_group" USING btree ("documentTypeId");--> statement-breakpoint
CREATE UNIQUE INDEX "document_field_group_active_key_idx" ON "document_field_group" USING btree ("documentTypeId","key") WHERE "document_field_group"."archived" = false;--> statement-breakpoint
CREATE INDEX "document_step_document_type_id_idx" ON "document_step" USING btree ("documentTypeId");--> statement-breakpoint
ALTER TABLE "document_field" ADD CONSTRAINT "document_field_stepId_document_step_id_fk" FOREIGN KEY ("stepId") REFERENCES "public"."document_step"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "document_field" ADD CONSTRAINT "document_field_groupId_document_field_group_id_fk" FOREIGN KEY ("groupId") REFERENCES "public"."document_field_group"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "request_value" ADD CONSTRAINT "request_value_field_item_unique" UNIQUE NULLS NOT DISTINCT("requestId","fieldId","itemIndex");--> statement-breakpoint
ALTER TABLE "document_field" ADD CONSTRAINT "document_field_phase_check" CHECK ("document_field"."phase" in ('questionnaire', 'documents')) NOT VALID;--> statement-breakpoint
ALTER TABLE "document_field" ADD CONSTRAINT "document_field_type_check" CHECK ("document_field"."fieldType" in ('text', 'textarea', 'date', 'number', 'select', 'file', 'email', 'phone', 'checkbox', 'radio', 'multiselect', 'amount')) NOT VALID;--> statement-breakpoint
ALTER TABLE "request_value" ADD CONSTRAINT "request_value_item_index_check" CHECK ("request_value"."itemIndex" is null or "request_value"."itemIndex" >= 0) NOT VALID;--> statement-breakpoint
-- Données : chaque démarche existante reçoit une étape « Informations » qui reprend ses champs
-- (archivés compris) ; les pièces jointes existantes relèvent de la phase « documents » (D1).
-- Aucune demande n'est modifiée.
INSERT INTO "document_step" ("documentTypeId", "title", "sortOrder")
SELECT DISTINCT "documentTypeId", 'Informations', 10 FROM "document_field";--> statement-breakpoint
UPDATE "document_field" f SET "stepId" = s."id"
FROM "document_step" s
WHERE s."documentTypeId" = f."documentTypeId" AND f."stepId" IS NULL;--> statement-breakpoint
UPDATE "document_field" SET "phase" = 'documents' WHERE "fieldType" = 'file';
