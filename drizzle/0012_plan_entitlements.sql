-- Lot G : formule incluse dans les abonnements (honoraires offerts), index des droits du client.
ALTER TABLE "document_offer" ADD COLUMN "includedFromPlan" text;--> statement-breakpoint
CREATE INDEX "subscription_user_id_status_idx" ON "subscription" USING btree ("userId","status");--> statement-breakpoint
ALTER TABLE "document_offer" ADD CONSTRAINT "document_offer_included_from_plan_check" CHECK ("document_offer"."includedFromPlan" is null or "document_offer"."includedFromPlan" in ('starter', 'pro', 'enterprise')) NOT VALID;