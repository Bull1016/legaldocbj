CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"accountId" text NOT NULL,
	"providerId" text NOT NULL,
	"userId" text NOT NULL,
	"accessToken" text,
	"refreshToken" text,
	"idToken" text,
	"accessTokenExpiresAt" timestamp,
	"refreshTokenExpiresAt" timestamp,
	"scope" text,
	"password" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "audit_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"actorId" text NOT NULL,
	"actorName" text,
	"actorRole" text NOT NULL,
	"action" text NOT NULL,
	"entityType" text NOT NULL,
	"entityId" text,
	"details" text,
	"ipAddress" text,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "company" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"userId" text NOT NULL,
	"name" text NOT NULL,
	"legalForm" text NOT NULL,
	"rccm" text,
	"ifu" text,
	"capital" integer DEFAULT 0,
	"address" text,
	"city" text DEFAULT 'Cotonou',
	"country" text DEFAULT 'BJ' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "company_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
CREATE TABLE "category" (
	"id" serial PRIMARY KEY NOT NULL,
	"domain" text NOT NULL,
	"name" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "category_domain_check" CHECK ("category"."domain" in ('document_type', 'legal_template', 'resource_article'))
);
--> statement-breakpoint
CREATE TABLE "document_field" (
	"id" serial PRIMARY KEY NOT NULL,
	"documentTypeId" integer NOT NULL,
	"label" text NOT NULL,
	"fieldKey" text NOT NULL,
	"fieldType" text DEFAULT 'text' NOT NULL,
	"required" boolean DEFAULT true NOT NULL,
	"options" jsonb,
	"helpText" text,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "document_field_type_check" CHECK ("document_field"."fieldType" in ('text', 'textarea', 'date', 'number', 'select', 'file'))
);
--> statement-breakpoint
CREATE TABLE "document_type" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"category" text,
	"categoryId" integer,
	"price" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"country" text DEFAULT 'BJ' NOT NULL,
	"createdBy" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "document_type_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "document_type_slug_unique" UNIQUE("slug"),
	CONSTRAINT "document_type_price_check" CHECK ("document_type"."price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "legal_advice" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"userId" text NOT NULL,
	"subject" text NOT NULL,
	"category" text DEFAULT 'Question Juridique' NOT NULL,
	"description" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"assignedAgentId" text,
	"response" text,
	"answeredBy" text,
	"answeredAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "legal_advice_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "legal_advice_status_check" CHECK ("legal_advice"."status" in ('pending', 'assigned', 'answered', 'closed'))
);
--> statement-breakpoint
CREATE TABLE "legal_template" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"categoryId" integer,
	"description" text,
	"fields" jsonb,
	"content" text NOT NULL,
	"isFree" boolean DEFAULT true NOT NULL,
	"price" integer DEFAULT 0 NOT NULL,
	"published" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "legal_template_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "legal_template_price_check" CHECK ("legal_template"."price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "obligation" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"companyId" integer NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"dueDate" timestamp NOT NULL,
	"category" text DEFAULT 'Fiscale' NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"completedAt" timestamp,
	"reminderSentAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "obligation_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
CREATE TABLE "payment" (
	"id" serial PRIMARY KEY NOT NULL,
	"reference" text NOT NULL,
	"userId" text NOT NULL,
	"requestId" integer,
	"subscriptionId" integer,
	"amount" integer NOT NULL,
	"currency" text DEFAULT 'XOF' NOT NULL,
	"provider" text DEFAULT 'fedapay' NOT NULL,
	"transactionId" text,
	"paymentUrl" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"mode" text,
	"legalHold" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "payment_reference_unique" UNIQUE("reference"),
	CONSTRAINT "payment_status_check" CHECK ("payment"."status" in ('pending', 'approved', 'declined', 'canceled')),
	CONSTRAINT "payment_amount_check" CHECK ("payment"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "rateLimit" (
	"id" text PRIMARY KEY NOT NULL,
	"key" text NOT NULL,
	"count" integer NOT NULL,
	"lastRequest" bigint NOT NULL,
	CONSTRAINT "rateLimit_key_unique" UNIQUE("key")
);
--> statement-breakpoint
CREATE TABLE "request" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"reference" text NOT NULL,
	"userId" text NOT NULL,
	"documentTypeId" integer NOT NULL,
	"companyId" integer,
	"status" text DEFAULT 'draft' NOT NULL,
	"paymentStatus" text DEFAULT 'unpaid' NOT NULL,
	"assignedTo" text,
	"notes" text,
	"legalHold" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "request_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "request_reference_unique" UNIQUE("reference"),
	CONSTRAINT "request_status_check" CHECK ("request"."status" in ('draft', 'submitted', 'in_review', 'need_info', 'completed', 'rejected')),
	CONSTRAINT "request_payment_status_check" CHECK ("request"."paymentStatus" in ('unpaid', 'pending', 'paid'))
);
--> statement-breakpoint
CREATE TABLE "request_event" (
	"id" serial PRIMARY KEY NOT NULL,
	"requestId" integer NOT NULL,
	"actorId" text NOT NULL,
	"actorName" text,
	"type" text NOT NULL,
	"message" text,
	"createdAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "request_value" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"requestId" integer NOT NULL,
	"fieldId" integer NOT NULL,
	"fieldKey" text NOT NULL,
	"value" text,
	"fileUrl" text,
	"fileName" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "request_value_publicId_unique" UNIQUE("publicId")
);
--> statement-breakpoint
CREATE TABLE "resource_article" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"title" text NOT NULL,
	"slug" text NOT NULL,
	"category" text NOT NULL,
	"categoryId" integer,
	"summary" text,
	"content" text NOT NULL,
	"country" text DEFAULT 'BJ' NOT NULL,
	"published" boolean DEFAULT true NOT NULL,
	"archivedAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "resource_article_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "resource_article_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
CREATE TABLE "session" (
	"id" text PRIMARY KEY NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"token" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	"ipAddress" text,
	"userAgent" text,
	"userId" text NOT NULL,
	CONSTRAINT "session_token_unique" UNIQUE("token")
);
--> statement-breakpoint
CREATE TABLE "subscription" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"companyId" integer NOT NULL,
	"userId" text NOT NULL,
	"plan" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"price" integer DEFAULT 0 NOT NULL,
	"startDate" timestamp DEFAULT now() NOT NULL,
	"endDate" timestamp,
	"canceledAt" timestamp,
	"reminderSentAt" timestamp,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "subscription_status_check" CHECK ("subscription"."status" in ('pending', 'active', 'canceled', 'expired')),
	CONSTRAINT "subscription_price_check" CHECK ("subscription"."price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "twoFactor" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"secret" text NOT NULL,
	"backupCodes" text NOT NULL,
	"verified" boolean DEFAULT true NOT NULL,
	"failedVerificationCount" integer DEFAULT 0 NOT NULL,
	"lockedUntil" timestamp
);
--> statement-breakpoint
CREATE TABLE "user" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"email" text NOT NULL,
	"emailVerified" boolean DEFAULT false NOT NULL,
	"image" text,
	"role" text DEFAULT 'client' NOT NULL,
	"twoFactorEnabled" boolean DEFAULT false NOT NULL,
	"twoFactorSecret" text,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "user_email_unique" UNIQUE("email"),
	CONSTRAINT "user_role_check" CHECK ("user"."role" in ('admin', 'agent', 'client'))
);
--> statement-breakpoint
CREATE TABLE "verification" (
	"id" text PRIMARY KEY NOT NULL,
	"identifier" text NOT NULL,
	"value" text NOT NULL,
	"expiresAt" timestamp NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "company" ADD CONSTRAINT "company_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_field" ADD CONSTRAINT "document_field_documentTypeId_document_type_id_fk" FOREIGN KEY ("documentTypeId") REFERENCES "public"."document_type"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_type" ADD CONSTRAINT "document_type_categoryId_category_id_fk" FOREIGN KEY ("categoryId") REFERENCES "public"."category"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_advice" ADD CONSTRAINT "legal_advice_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_advice" ADD CONSTRAINT "legal_advice_assignedAgentId_user_id_fk" FOREIGN KEY ("assignedAgentId") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_advice" ADD CONSTRAINT "legal_advice_answeredBy_user_id_fk" FOREIGN KEY ("answeredBy") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "legal_template" ADD CONSTRAINT "legal_template_categoryId_category_id_fk" FOREIGN KEY ("categoryId") REFERENCES "public"."category"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "obligation" ADD CONSTRAINT "obligation_companyId_company_id_fk" FOREIGN KEY ("companyId") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_requestId_request_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payment" ADD CONSTRAINT "payment_subscriptionId_subscription_id_fk" FOREIGN KEY ("subscriptionId") REFERENCES "public"."subscription"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_documentTypeId_document_type_id_fk" FOREIGN KEY ("documentTypeId") REFERENCES "public"."document_type"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_companyId_company_id_fk" FOREIGN KEY ("companyId") REFERENCES "public"."company"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_assignedTo_user_id_fk" FOREIGN KEY ("assignedTo") REFERENCES "public"."user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_event" ADD CONSTRAINT "request_event_requestId_request_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "request_value" ADD CONSTRAINT "request_value_requestId_request_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "resource_article" ADD CONSTRAINT "resource_article_categoryId_category_id_fk" FOREIGN KEY ("categoryId") REFERENCES "public"."category"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "session" ADD CONSTRAINT "session_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_companyId_company_id_fk" FOREIGN KEY ("companyId") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription" ADD CONSTRAINT "subscription_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "twoFactor" ADD CONSTRAINT "twoFactor_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_log_entity_idx" ON "audit_log" USING btree ("entityType","entityId");--> statement-breakpoint
CREATE INDEX "audit_log_created_at_idx" ON "audit_log" USING btree ("createdAt");--> statement-breakpoint
CREATE INDEX "audit_log_action_idx" ON "audit_log" USING btree ("action");--> statement-breakpoint
CREATE INDEX "company_user_id_idx" ON "company" USING btree ("userId");--> statement-breakpoint
CREATE UNIQUE INDEX "category_domain_name_unique" ON "category" USING btree ("domain",lower("name"));--> statement-breakpoint
CREATE INDEX "document_field_document_type_id_idx" ON "document_field" USING btree ("documentTypeId");--> statement-breakpoint
CREATE UNIQUE INDEX "document_field_active_key_idx" ON "document_field" USING btree ("documentTypeId","fieldKey") WHERE "document_field"."archived" = false;--> statement-breakpoint
CREATE INDEX "legal_advice_user_id_idx" ON "legal_advice" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "legal_advice_status_idx" ON "legal_advice" USING btree ("status");--> statement-breakpoint
CREATE INDEX "obligation_company_id_idx" ON "obligation" USING btree ("companyId");--> statement-breakpoint
CREATE INDEX "obligation_due_date_idx" ON "obligation" USING btree ("dueDate");--> statement-breakpoint
CREATE INDEX "payment_user_id_idx" ON "payment" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "payment_transaction_id_idx" ON "payment" USING btree ("transactionId");--> statement-breakpoint
CREATE INDEX "payment_subscription_id_idx" ON "payment" USING btree ("subscriptionId");--> statement-breakpoint
CREATE INDEX "payment_request_id_idx" ON "payment" USING btree ("requestId");--> statement-breakpoint
CREATE INDEX "request_user_id_idx" ON "request" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "request_status_idx" ON "request" USING btree ("status");--> statement-breakpoint
CREATE INDEX "request_assigned_to_idx" ON "request" USING btree ("assignedTo");--> statement-breakpoint
CREATE INDEX "request_event_request_id_idx" ON "request_event" USING btree ("requestId");--> statement-breakpoint
CREATE INDEX "request_value_request_id_idx" ON "request_value" USING btree ("requestId");--> statement-breakpoint
CREATE INDEX "subscription_company_id_idx" ON "subscription" USING btree ("companyId");--> statement-breakpoint
CREATE UNIQUE INDEX "subscription_one_pending_per_company_idx" ON "subscription" USING btree ("companyId") WHERE "subscription"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "two_factor_user_id_idx" ON "twoFactor" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "two_factor_secret_idx" ON "twoFactor" USING btree ("secret");