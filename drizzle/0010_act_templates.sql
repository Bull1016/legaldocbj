CREATE TABLE "document_type_template" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"documentTypeId" integer NOT NULL,
	"templateId" integer NOT NULL,
	"label" text NOT NULL,
	"format" text DEFAULT 'docx' NOT NULL,
	"mapping" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "document_type_template_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "document_type_template_format_check" CHECK ("document_type_template"."format" in ('docx', 'pdf'))
);
--> statement-breakpoint
CREATE TABLE "request_act" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"requestId" integer NOT NULL,
	"documentTemplateId" integer,
	"templateId" integer,
	"label" text NOT NULL,
	"format" text DEFAULT 'docx' NOT NULL,
	"content" text NOT NULL,
	"missing" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"deliverableId" integer,
	"generatedBy" text,
	"updatedBy" text,
	"publishedBy" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"publishedAt" timestamp,
	CONSTRAINT "request_act_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "request_act_status_check" CHECK ("request_act"."status" in ('draft', 'published')),
	CONSTRAINT "request_act_format_check" CHECK ("request_act"."format" in ('docx', 'pdf'))
);
--> statement-breakpoint
ALTER TABLE "document_type_template" ADD CONSTRAINT "document_type_template_documentTypeId_document_type_id_fk" FOREIGN KEY ("documentTypeId") REFERENCES "public"."document_type"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_type_template" ADD CONSTRAINT "document_type_template_templateId_legal_template_id_fk" FOREIGN KEY ("templateId") REFERENCES "public"."legal_template"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_act" ADD CONSTRAINT "request_act_requestId_request_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_act" ADD CONSTRAINT "request_act_documentTemplateId_document_type_template_id_fk" FOREIGN KEY ("documentTemplateId") REFERENCES "public"."document_type_template"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_act" ADD CONSTRAINT "request_act_templateId_legal_template_id_fk" FOREIGN KEY ("templateId") REFERENCES "public"."legal_template"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_act" ADD CONSTRAINT "request_act_deliverableId_request_deliverable_id_fk" FOREIGN KEY ("deliverableId") REFERENCES "public"."request_deliverable"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_act" ADD CONSTRAINT "request_act_generatedBy_user_id_fk" FOREIGN KEY ("generatedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_act" ADD CONSTRAINT "request_act_updatedBy_user_id_fk" FOREIGN KEY ("updatedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_act" ADD CONSTRAINT "request_act_publishedBy_user_id_fk" FOREIGN KEY ("publishedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "document_type_template_unique_idx" ON "document_type_template" USING btree ("documentTypeId","templateId");--> statement-breakpoint
CREATE INDEX "request_act_request_id_idx" ON "request_act" USING btree ("requestId");--> statement-breakpoint
CREATE UNIQUE INDEX "request_act_one_draft_idx" ON "request_act" USING btree ("requestId","documentTemplateId") WHERE "request_act"."status" = 'draft';