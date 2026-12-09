CREATE TABLE "request_deliverable" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"requestId" integer NOT NULL,
	"label" text NOT NULL,
	"fileUrl" text NOT NULL,
	"fileName" text NOT NULL,
	"contentType" text NOT NULL,
	"size" integer NOT NULL,
	"uploadedBy" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"archivedAt" timestamp,
	"archivedBy" text,
	CONSTRAINT "request_deliverable_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "request_deliverable_size_check" CHECK ("request_deliverable"."size" >= 0)
);
--> statement-breakpoint
ALTER TABLE "request_deliverable" ADD CONSTRAINT "request_deliverable_requestId_request_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_deliverable" ADD CONSTRAINT "request_deliverable_uploadedBy_user_id_fk" FOREIGN KEY ("uploadedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_deliverable" ADD CONSTRAINT "request_deliverable_archivedBy_user_id_fk" FOREIGN KEY ("archivedBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "request_deliverable_request_id_idx" ON "request_deliverable" USING btree ("requestId");