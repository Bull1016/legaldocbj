ALTER TABLE "company" ADD COLUMN "publicId" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "document_type" ADD COLUMN "publicId" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "legal_advice" ADD COLUMN "publicId" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "legal_template" ADD COLUMN "publicId" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "obligation" ADD COLUMN "publicId" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "publicId" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "request_value" ADD COLUMN "publicId" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "resource_article" ADD COLUMN "publicId" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "subscription" ADD COLUMN "publicId" uuid DEFAULT gen_random_uuid() NOT NULL;--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_publicId_unique" UNIQUE("publicId");--> statement-breakpoint
ALTER TABLE "document_type" ADD CONSTRAINT "document_type_publicId_unique" UNIQUE("publicId");--> statement-breakpoint
ALTER TABLE "legal_advice" ADD CONSTRAINT "legal_advice_publicId_unique" UNIQUE("publicId");--> statement-breakpoint
ALTER TABLE "legal_template" ADD CONSTRAINT "legal_template_publicId_unique" UNIQUE("publicId");--> statement-breakpoint
ALTER TABLE "obligation" ADD CONSTRAINT "obligation_publicId_unique" UNIQUE("publicId");--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_publicId_unique" UNIQUE("publicId");--> statement-breakpoint
ALTER TABLE "request_value" ADD CONSTRAINT "request_value_publicId_unique" UNIQUE("publicId");--> statement-breakpoint
ALTER TABLE "resource_article" ADD CONSTRAINT "resource_article_publicId_unique" UNIQUE("publicId");--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_publicId_unique" UNIQUE("publicId");