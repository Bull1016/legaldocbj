CREATE TABLE "invoice" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"number" text NOT NULL,
	"paymentId" integer NOT NULL,
	"userId" text NOT NULL,
	"requestId" integer,
	"subscriptionId" integer,
	"customerName" text NOT NULL,
	"customerEmail" text NOT NULL,
	"customerCompany" text,
	"customerIfu" text,
	"customerAddress" text,
	"issuer" jsonb NOT NULL,
	"lines" jsonb NOT NULL,
	"currency" text DEFAULT 'XOF' NOT NULL,
	"subtotal" integer NOT NULL,
	"taxRate" integer DEFAULT 0 NOT NULL,
	"taxAmount" integer DEFAULT 0 NOT NULL,
	"total" integer NOT NULL,
	"paymentReference" text NOT NULL,
	"paymentMode" text,
	"paidAt" timestamp NOT NULL,
	"issuedAt" timestamp DEFAULT now() NOT NULL,
	"mecefCode" text,
	"mecefQrCode" text,
	"mecefSignedAt" timestamp,
	CONSTRAINT "invoice_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "invoice_number_unique" UNIQUE("number"),
	CONSTRAINT "invoice_paymentId_unique" UNIQUE("paymentId"),
	CONSTRAINT "invoice_amounts_check" CHECK ("invoice"."subtotal" >= 0 and "invoice"."taxAmount" >= 0 and "invoice"."total" = "invoice"."subtotal" + "invoice"."taxAmount"),
	CONSTRAINT "invoice_tax_rate_check" CHECK ("invoice"."taxRate" >= 0 and "invoice"."taxRate" <= 100)
);
--> statement-breakpoint
CREATE TABLE "invoice_counter" (
	"year" integer PRIMARY KEY NOT NULL,
	"last" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_paymentId_payment_id_fk" FOREIGN KEY ("paymentId") REFERENCES "public"."payment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_userId_user_id_fk" FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_requestId_request_id_fk" FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoice" ADD CONSTRAINT "invoice_subscriptionId_subscription_id_fk" FOREIGN KEY ("subscriptionId") REFERENCES "public"."subscription"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invoice_user_id_idx" ON "invoice" USING btree ("userId");--> statement-breakpoint
CREATE INDEX "invoice_request_id_idx" ON "invoice" USING btree ("requestId");--> statement-breakpoint
CREATE INDEX "invoice_subscription_id_idx" ON "invoice" USING btree ("subscriptionId");