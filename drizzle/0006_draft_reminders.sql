CREATE TABLE "email_preference" (
	"userId" text PRIMARY KEY NOT NULL,
	"unsubscribeToken" uuid DEFAULT gen_random_uuid() NOT NULL,
	"draftRemindersOptOutAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "email_preference_unsubscribeToken_unique" UNIQUE("unsubscribeToken")
);
--> statement-breakpoint
ALTER TABLE "request" DROP CONSTRAINT "request_status_check";--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "draftReminderCount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "draftReminderSentAt" timestamp;--> statement-breakpoint
ALTER TABLE "email_preference" ADD CONSTRAINT "email_preference_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_status_check" CHECK ("request"."status" in ('draft', 'awaiting_documents', 'submitted', 'in_review', 'need_info', 'completed', 'rejected')) NOT VALID;