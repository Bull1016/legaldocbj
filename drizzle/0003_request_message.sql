CREATE TABLE "request_message" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"requestId" integer NOT NULL,
	"authorId" text,
	"authorRole" text NOT NULL,
	"body" text NOT NULL,
	"attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"readByClientAt" timestamp,
	"readByStaffAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "request_message_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "request_message_author_role_check" CHECK ("request_message"."authorRole" in ('client', 'agent', 'admin')),
	CONSTRAINT "request_message_body_check" CHECK (char_length("request_message"."body") between 1 and 5000)
);
--> statement-breakpoint
CREATE TABLE "request_message_notification" (
	"requestId" integer NOT NULL,
	"recipientId" text NOT NULL,
	"lastSentAt" timestamp NOT NULL,
	CONSTRAINT "request_message_notification_requestId_recipientId_pk" PRIMARY KEY("requestId","recipientId")
);
--> statement-breakpoint
ALTER TABLE "request_message" ADD CONSTRAINT "request_message_requestId_request_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_message" ADD CONSTRAINT "request_message_authorId_user_id_fk" FOREIGN KEY ("authorId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_message_notification" ADD CONSTRAINT "request_message_notification_requestId_request_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_message_notification" ADD CONSTRAINT "request_message_notification_recipientId_user_id_fk" FOREIGN KEY ("recipientId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "request_message_request_id_idx" ON "request_message" USING btree ("requestId","createdAt");--> statement-breakpoint
CREATE INDEX "request_message_unread_staff_idx" ON "request_message" USING btree ("requestId") WHERE "request_message"."authorRole" = 'client' and "request_message"."readByStaffAt" is null;