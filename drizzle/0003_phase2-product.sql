-- Phase 2 de l'audit : fonctionnalités produit.
-- Retouché à la main après `drizzle-kit generate` : conversion texte → jsonb des
-- champs de modèles, échéance des abonnements existants, CHECK en NOT VALID
-- (validation : docs/sql/validate-phase1-constraints.sql).
ALTER TABLE "legal_template" ADD COLUMN "fields_json" jsonb;--> statement-breakpoint
UPDATE "legal_template" SET "fields_json" = CASE
	WHEN "fields" IS NOT NULL AND left(btrim("fields"), 1) = '[' THEN btrim("fields")::jsonb
	ELSE NULL
END;--> statement-breakpoint
ALTER TABLE "legal_template" DROP COLUMN "fields";--> statement-breakpoint
ALTER TABLE "legal_template" RENAME COLUMN "fields_json" TO "fields";--> statement-breakpoint
ALTER TABLE "legal_advice" ADD COLUMN "answeredBy" text;--> statement-breakpoint
ALTER TABLE "legal_advice" ADD COLUMN "answeredAt" timestamp;--> statement-breakpoint
ALTER TABLE "legal_template" ADD COLUMN "published" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "obligation" ADD COLUMN "completedAt" timestamp;--> statement-breakpoint
ALTER TABLE "obligation" ADD COLUMN "reminderSentAt" timestamp;--> statement-breakpoint
ALTER TABLE "obligation" ADD COLUMN "updatedAt" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "canceledAt" timestamp;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "reminderSentAt" timestamp;--> statement-breakpoint
-- Abonnements activés avant la gestion des échéances (actifs « à vie ») :
-- 30 jours de grâce à compter de la migration.
UPDATE "subscription" SET "endDate" = now() + interval '30 days' WHERE "status" = 'active' AND "endDate" IS NULL;--> statement-breakpoint
-- « En retard » se déduit désormais de la date d'échéance.
UPDATE "obligation" SET "status" = 'pending' WHERE "status" = 'overdue';--> statement-breakpoint
ALTER TABLE "legal_advice" ADD CONSTRAINT "legal_advice_answeredBy_user_id_fk" FOREIGN KEY ("answeredBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "legal_advice_status_idx" ON "legal_advice" USING btree ("status");--> statement-breakpoint
CREATE INDEX "obligation_due_date_idx" ON "obligation" USING btree ("dueDate");--> statement-breakpoint
CREATE INDEX "payment_request_id_idx" ON "payment" USING btree ("requestId");--> statement-breakpoint
ALTER TABLE "legal_advice" ADD CONSTRAINT "legal_advice_status_check" CHECK ("legal_advice"."status" in ('pending', 'assigned', 'answered', 'closed')) NOT VALID;--> statement-breakpoint
ALTER TABLE "legal_template" ADD CONSTRAINT "legal_template_price_check" CHECK ("legal_template"."price" >= 0) NOT VALID;