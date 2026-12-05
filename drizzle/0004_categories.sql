-- Lot 2 du plan de correction (test manuel) : catégories gérées en base.
-- Retouché à la main après `drizzle-kit generate` :
--  * reprise des catégories texte existantes, par domaine, espaces normalisés et
--    doublons de casse fusionnés (« STATUTS » et « Statuts » → « Statuts » : on évite
--    le tout-majuscules, puis on garde l'orthographe la plus utilisée) ;
--  * `categoryId` renseigné et texte `category` aligné sur le nom retenu
--    (la colonne texte reste lue par les pages publiques) ;
--  * clés étrangères ajoutées en NOT VALID. Valider ensuite avec
--    docs/sql/validate-categories-constraints.sql.
CREATE TABLE "category" (
	"id" serial PRIMARY KEY NOT NULL,
	"domain" text NOT NULL,
	"name" text NOT NULL,
	"createdAt" timestamp DEFAULT now() NOT NULL,
	"updatedAt" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "category_domain_check" CHECK ("category"."domain" in ('document_type', 'legal_template', 'resource_article'))
);
--> statement-breakpoint
ALTER TABLE "document_type" ADD COLUMN "categoryId" integer;--> statement-breakpoint
ALTER TABLE "legal_template" ADD COLUMN "categoryId" integer;--> statement-breakpoint
ALTER TABLE "resource_article" ADD COLUMN "categoryId" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "category_domain_name_unique" ON "category" USING btree ("domain",lower("name"));--> statement-breakpoint
INSERT INTO "category" ("domain", "name")
SELECT DISTINCT ON (lower(n)) 'document_type', n
FROM (
	SELECT regexp_replace(btrim("category"), '\s+', ' ', 'g') AS n, count(*) AS uses
	FROM "document_type"
	WHERE "category" IS NOT NULL AND btrim("category") <> ''
	GROUP BY 1
) AS existing
-- Orthographe retenue : pas tout en majuscules si possible, puis la plus utilisée.
ORDER BY lower(n), (n = upper(n) AND n <> lower(n)), uses DESC, n;--> statement-breakpoint
UPDATE "document_type" AS t
SET "categoryId" = c."id", "category" = c."name"
FROM "category" AS c
WHERE c."domain" = 'document_type'
	AND lower(c."name") = lower(regexp_replace(btrim(t."category"), '\s+', ' ', 'g'));--> statement-breakpoint
INSERT INTO "category" ("domain", "name")
SELECT DISTINCT ON (lower(n)) 'legal_template', n
FROM (
	SELECT regexp_replace(btrim("category"), '\s+', ' ', 'g') AS n, count(*) AS uses
	FROM "legal_template"
	WHERE "category" IS NOT NULL AND btrim("category") <> ''
	GROUP BY 1
) AS existing
-- Orthographe retenue : pas tout en majuscules si possible, puis la plus utilisée.
ORDER BY lower(n), (n = upper(n) AND n <> lower(n)), uses DESC, n;--> statement-breakpoint
UPDATE "legal_template" AS t
SET "categoryId" = c."id", "category" = c."name"
FROM "category" AS c
WHERE c."domain" = 'legal_template'
	AND lower(c."name") = lower(regexp_replace(btrim(t."category"), '\s+', ' ', 'g'));--> statement-breakpoint
INSERT INTO "category" ("domain", "name")
SELECT DISTINCT ON (lower(n)) 'resource_article', n
FROM (
	SELECT regexp_replace(btrim("category"), '\s+', ' ', 'g') AS n, count(*) AS uses
	FROM "resource_article"
	WHERE "category" IS NOT NULL AND btrim("category") <> ''
	GROUP BY 1
) AS existing
-- Orthographe retenue : pas tout en majuscules si possible, puis la plus utilisée.
ORDER BY lower(n), (n = upper(n) AND n <> lower(n)), uses DESC, n;--> statement-breakpoint
UPDATE "resource_article" AS t
SET "categoryId" = c."id", "category" = c."name"
FROM "category" AS c
WHERE c."domain" = 'resource_article'
	AND lower(c."name") = lower(regexp_replace(btrim(t."category"), '\s+', ' ', 'g'));--> statement-breakpoint
ALTER TABLE "document_type" ADD CONSTRAINT "document_type_categoryId_category_id_fk" FOREIGN KEY ("categoryId") REFERENCES "public"."category"("id") ON DELETE restrict ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "legal_template" ADD CONSTRAINT "legal_template_categoryId_category_id_fk" FOREIGN KEY ("categoryId") REFERENCES "public"."category"("id") ON DELETE restrict ON UPDATE no action NOT VALID;--> statement-breakpoint
ALTER TABLE "resource_article" ADD CONSTRAINT "resource_article_categoryId_category_id_fk" FOREIGN KEY ("categoryId") REFERENCES "public"."category"("id") ON DELETE restrict ON UPDATE no action NOT VALID;