CREATE TABLE "document_fee" (
	"id" serial PRIMARY KEY NOT NULL,
	"offerId" integer NOT NULL,
	"label" text NOT NULL,
	"amount" integer NOT NULL,
	"payee" text,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "document_fee_amount_check" CHECK ("document_fee"."amount" >= 0)
);
--> statement-breakpoint
CREATE TABLE "document_offer" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"documentTypeId" integer NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"price" integer DEFAULT 0 NOT NULL,
	"features" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"delayLabel" text,
	"highlight" boolean DEFAULT false NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"archived" boolean DEFAULT false NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "document_offer_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "document_offer_price_check" CHECK ("document_offer"."price" >= 0)
);
--> statement-breakpoint
CREATE TABLE "document_option" (
	"id" serial PRIMARY KEY NOT NULL,
	"publicId" uuid DEFAULT gen_random_uuid() NOT NULL,
	"documentTypeId" integer NOT NULL,
	"key" text NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"price" integer DEFAULT 0 NOT NULL,
	"offerKeys" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sortOrder" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "document_option_publicId_unique" UNIQUE("publicId"),
	CONSTRAINT "document_option_price_check" CHECK ("document_option"."price" >= 0)
);
--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "offerId" integer;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "pricing" jsonb;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "servicesAmount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "optionsAmount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "feesAmount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "request" ADD COLUMN "totalAmount" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "document_fee" ADD CONSTRAINT "document_fee_offerId_document_offer_id_fk" FOREIGN KEY ("offerId") REFERENCES "public"."document_offer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_offer" ADD CONSTRAINT "document_offer_documentTypeId_document_type_id_fk" FOREIGN KEY ("documentTypeId") REFERENCES "public"."document_type"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_option" ADD CONSTRAINT "document_option_documentTypeId_document_type_id_fk" FOREIGN KEY ("documentTypeId") REFERENCES "public"."document_type"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "document_fee_offer_id_idx" ON "document_fee" USING btree ("offerId");--> statement-breakpoint
CREATE INDEX "document_offer_document_type_id_idx" ON "document_offer" USING btree ("documentTypeId");--> statement-breakpoint
CREATE UNIQUE INDEX "document_offer_active_key_idx" ON "document_offer" USING btree ("documentTypeId","key") WHERE "document_offer"."archived" = false;--> statement-breakpoint
CREATE UNIQUE INDEX "document_option_key_idx" ON "document_option" USING btree ("documentTypeId","key");--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_offerId_document_offer_id_fk" FOREIGN KEY ("offerId") REFERENCES "public"."document_offer"("id") ON DELETE set null ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "request" ADD CONSTRAINT "request_amounts_check" CHECK ("request"."servicesAmount" >= 0 and "request"."optionsAmount" >= 0 and "request"."feesAmount" >= 0 and "request"."totalAmount" = "request"."servicesAmount" + "request"."optionsAmount" + "request"."feesAmount") NOT VALID;--> statement-breakpoint
-- Données (lot D) : chaque démarche reçoit une formule « Standard » au prix actuel, sans frais
-- légaux ni option ; `document_type.price` devient le prix d'appel (identique ici).
INSERT INTO "document_offer" ("documentTypeId", "key", "name", "price", "highlight", "sortOrder")
SELECT "id", 'standard', 'Standard', "price", true, 0 FROM "document_type";--> statement-breakpoint
-- Demandes existantes : rattachées à cette formule. Montant figé = montant effectivement payé
-- (dernier paiement approuvé) s'il existe, sinon le prix actuel de la démarche.
WITH amounts AS (
	SELECT r."id", o."id" AS "offerId",
		COALESCE(
			(SELECT p."amount" FROM "payment" p WHERE p."requestId" = r."id" AND p."status" = 'approved' ORDER BY p."updatedAt" DESC, p."id" DESC LIMIT 1),
			o."price"
		) AS "amount"
	FROM "request" r
	JOIN "document_offer" o ON o."documentTypeId" = r."documentTypeId" AND o."key" = 'standard'
)
UPDATE "request" AS r
SET "offerId" = a."offerId",
	"servicesAmount" = a."amount",
	"totalAmount" = a."amount",
	"pricing" = jsonb_build_object(
		'offer', jsonb_build_object('key', 'standard', 'name', 'Standard', 'price', a."amount"),
		'options', '[]'::jsonb,
		'fees', '[]'::jsonb
	)
FROM amounts a
WHERE a."id" = r."id";
