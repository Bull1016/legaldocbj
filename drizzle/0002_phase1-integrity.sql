-- Phase 1 de l'audit : intégrité des données.
-- Retouché à la main après `drizzle-kit generate` :
--  * options : conversion texte → jsonb en gérant les deux formats historiques
--    (JSON du seed et liste séparée par des virgules de l'éditeur) ;
--  * clés de champ en double archivées avant la création de l'index unique ;
--  * clés étrangères et CHECK ajoutées en NOT VALID : elles s'appliquent à toute
--    nouvelle écriture sans bloquer la migration sur d'anciennes données.
--    Valider ensuite avec docs/sql/validate-phase1-constraints.sql.
CREATE TABLE "rateLimit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"lastRequest" bigint NOT NULL,
	CONSTRAINT "rateLimit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
ALTER TABLE "document_field" ADD COLUMN "options_json" jsonb;--> statement-breakpoint
UPDATE "document_field" SET "options_json" = CASE
	WHEN "options" IS NULL OR btrim("options") = '' THEN NULL
	WHEN left(btrim("options"), 1) = '[' THEN btrim("options")::jsonb
	ELSE (
		SELECT jsonb_agg(btrim(t.opt) ORDER BY t.pos)
		FROM unnest(string_to_array("options", ',')) WITH ORDINALITY AS t(opt, pos)
		WHERE btrim(t.opt) <> ''
	)
END;--> statement-breakpoint
ALTER TABLE "document_field" DROP COLUMN "options";--> statement-breakpoint
ALTER TABLE "document_field" RENAME COLUMN "options_json" TO "options";--> statement-breakpoint
ALTER TABLE "subscription" ALTER COLUMN "status" SET DEFAULT 'pending';--> statement-breakpoint
ALTER TABLE "document_field" ADD COLUMN "archived" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "document_field" ADD COLUMN "updatedAt" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
-- Clés en double dans une même démarche (possibles avant la validation) : on garde la plus ancienne.
UPDATE "document_field" AS f SET "archived" = true
WHERE EXISTS (
	SELECT 1 FROM "document_field" AS g
	WHERE g."documentTypeId" = f."documentTypeId" AND g."fieldKey" = f."fieldKey" AND g."id" < f."id"
);--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "document_field" ADD CONSTRAINT "document_field_documentTypeId_document_type_id_fk" FOREIGN KEY ("documentTypeId") REFERENCES "public"."document_type"("id") ON DELETE cascade ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "legal_advice" ADD CONSTRAINT "legal_advice_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "legal_advice" ADD CONSTRAINT "legal_advice_assignedAgentId_user_id_fk" FOREIGN KEY ("assignedAgentId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_subscriptionId_subscription_id_fk" FOREIGN KEY ("subscriptionId") REFERENCES "public"."subscription"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_documentTypeId_document_type_id_fk" FOREIGN KEY ("documentTypeId") REFERENCES "public"."document_type"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_companyId_company_id_fk" FOREIGN KEY ("companyId") REFERENCES "public"."company"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_assignedTo_user_id_fk" FOREIGN KEY ("assignedTo") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "request_event" ADD CONSTRAINT "request_event_requestId_request_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "request_value" ADD CONSTRAINT "request_value_requestId_request_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action NOT VALID;--> statement-breakpoint
CREATE INDEX "audit_log_created_at_idx" ON "audit_log" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "audit_log_action_idx" ON "audit_log" USING btree ("action");--> statement-breakpoint
CREATE INDEX "document_field_document_type_id_idx" ON "document_field" USING btree ("documentTypeId");--> statement-breakpoint
CREATE UNIQUE INDEX "document_field_active_key_idx" ON "document_field" USING btree ("documentTypeId","fieldKey") WHERE "document_field"."archived" = false;--> statement-breakpoint
CREATE INDEX "legal_advice_user_id_idx" ON "legal_advice" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "payment_subscription_id_idx" ON "payment" USING btree ("subscriptionId");--> statement-breakpoint
CREATE INDEX "request_user_id_idx" ON "request" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "request_status_idx" ON "request" USING btree ("status");--> statement-breakpoint
CREATE INDEX "request_assigned_to_idx" ON "request" USING btree ("assignedTo");--> statement-breakpoint
CREATE INDEX "request_event_request_id_idx" ON "request_event" USING btree ("requestId");--> statement-breakpoint
CREATE INDEX "request_value_request_id_idx" ON "request_value" USING btree ("requestId");--> statement-breakpoint
ALTER TABLE "document_field" ADD CONSTRAINT "document_field_type_check" CHECK ("document_field"."fieldType" in ('text', 'textarea', 'date', 'number', 'select', 'file')) NOT VALID;--> statement-breakpoint
ALTER TABLE "document_type" ADD CONSTRAINT "document_type_price_check" CHECK ("document_type"."price" >= 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_status_check" CHECK ("payment"."status" in ('pending', 'approved', 'declined', 'canceled')) NOT VALID;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_amount_check" CHECK ("payment"."amount" >= 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_status_check" CHECK ("request"."status" in ('draft', 'submitted', 'in_review', 'need_info', 'completed', 'rejected')) NOT VALID;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_payment_status_check" CHECK ("request"."paymentStatus" in ('unpaid', 'pending', 'paid')) NOT VALID;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_status_check" CHECK ("subscription"."status" in ('pending', 'active', 'canceled', 'expired')) NOT VALID;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_price_check" CHECK ("subscription"."price" >= 0) NOT VALID;--> statement-breakpoint
ALTER TABLE "user" ADD CONSTRAINT "user_role_check" CHECK ("user"."role" in ('admin', 'agent', 'client')) NOT VALID;