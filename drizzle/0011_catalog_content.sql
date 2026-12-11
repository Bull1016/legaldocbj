CREATE TABLE "team_member" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"title" text NOT NULL,
	"credentials" text,
	"bio" text,
	"published" boolean DEFAULT false NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "team_member_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
CREATE TABLE "testimonial" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"authorName" text NOT NULL,
	"authorDetail" text,
	"content" text NOT NULL,
	"documentTypeId" integer,
	"consentAt" timestamp NOT NULL,
	"consentProof" text NOT NULL,
	"published" boolean DEFAULT false NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"createdBy" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "testimonial_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
ALTER TABLE "document_type" ADD COLUMN "tagline" text;--> statement-breakpoint
ALTER TABLE "document_type" ADD COLUMN "delayLabel" text;--> statement-breakpoint
ALTER TABLE "document_type" ADD COLUMN "includes" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "document_type" ADD COLUMN "steps" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "document_type" ADD COLUMN "faq" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "document_type" ADD COLUMN "seoTitle" text;--> statement-breakpoint
ALTER TABLE "document_type" ADD COLUMN "seoDescription" text;--> statement-breakpoint
ALTER TABLE "document_type" ADD COLUMN "sortOrder" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "testimonial" ADD CONSTRAINT "testimonial_documentTypeId_document_type_id_fk" FOREIGN KEY ("documentTypeId") REFERENCES "public"."document_type"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "team_member_published_idx" ON "team_member" USING btree ("published","sortOrder");--> statement-breakpoint
CREATE INDEX "testimonial_published_idx" ON "testimonial" USING btree ("published","sortOrder");