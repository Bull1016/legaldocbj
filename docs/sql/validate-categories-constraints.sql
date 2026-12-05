-- Validation des clés étrangères `categoryId` ajoutées en NOT VALID par drizzle/0004_categories.sql.
-- À lancer une fois la migration appliquée (verrou léger SHARE UPDATE EXCLUSIVE, sans bloquer les écritures).
ALTER TABLE "document_type" VALIDATE CONSTRAINT "document_type_categoryId_category_id_fk";
ALTER TABLE "legal_template" VALIDATE CONSTRAINT "legal_template_categoryId_category_id_fk";
ALTER TABLE "resource_article" VALIDATE CONSTRAINT "resource_article_categoryId_category_id_fk";
