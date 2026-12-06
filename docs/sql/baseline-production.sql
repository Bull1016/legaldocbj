-- Rattrapage ponctuel de la base de PRODUCTION (Neon, projet legaldocbj, branche main).
--
-- Contexte (vérifié le 03/12/2026) : la base a été créée par `db:push`, jamais par
-- `drizzle-kit migrate`. Elle n'a pas de table de suivi des migrations et il lui
-- manque une partie de 0000 (3 clés étrangères, 6 index) et la totalité de 0001.
-- Lancé tel quel, `pnpm db:migrate` tenterait de recréer les tables de 0000 et échouerait.
--
-- Ce script, à exécuter UNE fois avant `pnpm db:migrate` :
--   1. complète le schéma jusqu'à l'état exact de la migration 0001 ;
--   2. enregistre 0000 et 0001 comme appliquées dans drizzle.__drizzle_migrations
--      (même format que le migrateur Drizzle : hash SHA-256 du fichier, horodatage du journal).
-- Ensuite, `pnpm db:migrate` applique les migrations suivantes (0002 et au-delà).
--
-- Idempotent et transactionnel : en cas d'erreur, rien n'est appliqué.
-- Usage : psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f docs/sql/baseline-production.sql

-- 0. Garde-fou : ne rien faire si des migrations Drizzle sont déjà enregistrées.
DO $$
DECLARE
  already integer := 0;
BEGIN
  IF to_regclass('drizzle.__drizzle_migrations') IS NOT NULL THEN
    EXECUTE 'SELECT count(*) FROM drizzle.__drizzle_migrations' INTO already;
  END IF;
  IF already > 0 THEN
    RAISE EXCEPTION 'drizzle.__drizzle_migrations contient déjà des lignes : rattrapage inutile ou déjà fait.';
  END IF;
  IF to_regclass('public.user') IS NULL OR to_regclass('public.document_type') IS NULL THEN
    RAISE EXCEPTION 'Tables de base absentes : ce script ne s''applique qu''à la base de production existante.';
  END IF;
END $$;

-- 1. Éléments de 0000 absents de la production.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'obligation_companyId_company_id_fk') THEN
    ALTER TABLE "obligation" ADD CONSTRAINT "obligation_companyId_company_id_fk"
      FOREIGN KEY ("companyId") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_requestId_request_id_fk') THEN
    ALTER TABLE "payment" ADD CONSTRAINT "payment_requestId_request_id_fk"
      FOREIGN KEY ("requestId") REFERENCES "public"."request"("id") ON DELETE set null ON UPDATE no action;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'subscription_companyId_company_id_fk') THEN
    ALTER TABLE "subscription" ADD CONSTRAINT "subscription_companyId_company_id_fk"
      FOREIGN KEY ("companyId") REFERENCES "public"."company"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS "audit_log_entity_idx" ON "audit_log" USING btree ("entityType", "entityId");
CREATE INDEX IF NOT EXISTS "company_user_id_idx" ON "company" USING btree ("userId");
CREATE INDEX IF NOT EXISTS "obligation_company_id_idx" ON "obligation" USING btree ("companyId");
CREATE INDEX IF NOT EXISTS "payment_user_id_idx" ON "payment" USING btree ("userId");
CREATE INDEX IF NOT EXISTS "payment_transaction_id_idx" ON "payment" USING btree ("transactionId");
CREATE INDEX IF NOT EXISTS "subscription_company_id_idx" ON "subscription" USING btree ("companyId");

-- 2. Migration 0001 (absente en totalité), rendue idempotente.
CREATE TABLE IF NOT EXISTS "twoFactor" (
	"id" text PRIMARY KEY NOT NULL,
	"userId" text NOT NULL,
	"secret" text NOT NULL,
	"backupCodes" text NOT NULL,
	"verified" boolean DEFAULT true NOT NULL,
	"failedVerificationCount" integer DEFAULT 0 NOT NULL,
	"lockedUntil" timestamp
);
ALTER TABLE "payment" ADD COLUMN IF NOT EXISTS "paymentUrl" text;
ALTER TABLE "payment" ADD COLUMN IF NOT EXISTS "legalHold" boolean DEFAULT false NOT NULL;
ALTER TABLE "request" ADD COLUMN IF NOT EXISTS "legalHold" boolean DEFAULT false NOT NULL;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'twoFactor_userId_user_id_fk') THEN
    ALTER TABLE "twoFactor" ADD CONSTRAINT "twoFactor_userId_user_id_fk"
      FOREIGN KEY ("userId") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS "two_factor_user_id_idx" ON "twoFactor" USING btree ("userId");
CREATE INDEX IF NOT EXISTS "two_factor_secret_idx" ON "twoFactor" USING btree ("secret");

-- Données de 0001 : une seule souscription en attente par société (sans effet si aucune).
WITH "duplicate_pending" AS (
	SELECT "id", row_number() OVER (PARTITION BY "companyId" ORDER BY "createdAt" DESC, "id" DESC) AS "position"
	FROM "subscription" WHERE "status" = 'pending'
)
UPDATE "payment" SET "status" = 'canceled', "updatedAt" = now()
FROM "duplicate_pending"
WHERE "payment"."subscriptionId" = "duplicate_pending"."id" AND "duplicate_pending"."position" > 1 AND "payment"."status" = 'pending';
WITH "duplicate_pending" AS (
	SELECT "id", row_number() OVER (PARTITION BY "companyId" ORDER BY "createdAt" DESC, "id" DESC) AS "position"
	FROM "subscription" WHERE "status" = 'pending'
)
UPDATE "subscription" SET "status" = 'canceled'
FROM "duplicate_pending"
WHERE "subscription"."id" = "duplicate_pending"."id" AND "duplicate_pending"."position" > 1;
CREATE UNIQUE INDEX IF NOT EXISTS "subscription_one_pending_per_company_idx" ON "subscription" USING btree ("companyId") WHERE "subscription"."status" = 'pending';

-- 3. Enregistrement de 0000 et 0001 comme appliquées (format du migrateur Drizzle).
--    hash = sha256 du fichier SQL ; created_at = champ "when" de drizzle/meta/_journal.json.
CREATE SCHEMA IF NOT EXISTS "drizzle";
CREATE TABLE IF NOT EXISTS "drizzle"."__drizzle_migrations" (
	id SERIAL PRIMARY KEY,
	hash text NOT NULL,
	created_at bigint
);
INSERT INTO "drizzle"."__drizzle_migrations" ("hash", "created_at") VALUES
	('de1d5b1f121ea1d389a4a1bd3af997fefc6efde0e68d019d8e67745d6dfc6edc', 1787955886068), -- 0000_tan_vanisher
	('ec25a085015132514d4350e2eb1c00ec798e71680d20bb132c6d490f7b5ae86e', 1787959117769); -- 0001_platform-security-retention
