# lib — Logique serveur et domaine métier

Chargé quand on touche à `lib/`. Base de données : [`lib/db/CLAUDE.md`](db/CLAUDE.md).

## Modules

| Fichier | Rôle |
|---|---|
| `auth.ts` | Config Better Auth (pool `pg` brut, pas l'adaptateur Drizzle), plugin `twoFactor` |
| `session.ts` | `getSessionUser()` (React.cache, pour les pages) / `requireUser()` (pour les actions) — relit rôle et 2FA en base |
| `authz.ts` | `requireStaff` / `requireAdmin` (actions) ; `getStaffPageUser` / `getAdminPageUser` (pages, redirigent) |
| `actions.ts` | `runAction()` + `ActionError` : format `{ ok, data } \| { ok: false, error }` |
| `queries.ts` / `admin-queries.ts` | Lectures (server-only) de l'espace client / du back-office |
| `roles.ts` | RBAC `admin \| agent \| client`, `hasPermission` / `isStaff` / `isAdmin` |
| `status.ts` | Statuts, transitions (`STAFF_STATUS_TRANSITIONS`, `canStaffTransition`), types et phases de champs (`FIELD_TYPES`, `fieldTypeHasOptions`, `FIELD_PHASES`), `formatPrice` |
| `form-logic.ts` | **Pur, partagé client/serveur** : conditions `visibleIf`, découpage en étapes (`buildLayout`), résolution de la visibilité (`resolveForm`), règles des blocs répétables |
| `request-schema.ts` | **Pur, partagé** : normalisation des valeurs (téléphone +229, montant, date…), `validateAnswers` (brouillon / soumission, par étape), `displayFieldValue` |
| `request-answers.ts` | Pur : réponses ↔ lignes `request_value` ↔ arguments des actions |
| `questionnaire-rules.ts` | Pur : schéma Zod du questionnaire édité par l'admin et contrôles de cohérence (`checkQuestionnaire`) |
| `questionnaire.ts` | `loadFormDefinition` (server-only) : étapes, blocs et champs d'une démarche |
| `pricing.ts` | **Pur, partagé client/serveur** (lot D) : `computePricing` (formule + options + frais légaux, refus des options incompatibles), `defaultSelection`, `startingPrice`, `hasPricingChoice` |
| `offer-rules.ts` | Pur : schéma Zod et contrôles (`checkOffers`) des formules et options saisies dans le back-office |
| `offers.ts` | `loadPricingCatalog` / `getPricingCatalog` (server-only), `applyRequestPricing` : recalcule et fige le montant d'une demande dans la transaction |
| `act-template.ts` | **Pur, partagé client/serveur** (lot E1) : moteur des modèles d'actes (`parseActTemplate`, `renderActNodes`, sections répétées et conditions, `numberToFrenchWords`), contexte depuis les réponses (`buildActScope`), contrôle de la correspondance (`checkActMapping`) |
| `acts.ts` | Server-only (lot E1) : `loadActLinks` (modèles d'une démarche), `prepareActRendering` (rendu des actes d'une demande), `buildActFile` (Word/PDF) |
| `catalog.ts` | **Pur** (lot F1) : `CATALOG_SECTIONS` (ordre et intro des catégories Créer → Particuliers), `groupCatalog` |
| `service-content.ts` | **Pur, partagé** (lot F2) : `serviceContentSchema` (promesse, délai, inclus, étapes, FAQ, SEO), `serviceMetaTitle` / `serviceMetaDescription` |
| `seo.ts` | **Pur** (lot F4) : `siteUrl` / `absoluteUrl` (`NEXT_PUBLIC_APP_URL`), JSON-LD (`organizationJsonLd`, `serviceJsonLd`, `faqJsonLd`, `articleJsonLd`) et `serializeJsonLd` (échappé) |
| `sitemap.ts` / `og-image.tsx` | Sitemap lu en base (`buildSitemap`, server-only) ; rendu des images Open Graph (`next/og`) |
| `trust-rules.ts` / `trust.ts` | Lot F3 : schémas des témoignages (consentement obligatoire) et de l'équipe, seuil des indicateurs (`presentTrustStats`, `TRUST_STATS_MIN_SAMPLE`) ; lectures publiques (publiés seulement) et du back-office, `getTrustStats` calculé en base |
| `deliverables.ts` | `DELIVERABLE_STATUSES`, `insertDeliverable` (ligne, événement, audit, destinataire de l'e-mail) : partagé par le dépôt manuel et la publication d'un acte |
| `template-documents.ts` | Fichiers Word/PDF d'un texte (`buildTemplateFile`, navigateur et serveur) ; `fillTemplate` (bibliothèque) passe par `act-template` |
| `request-documents.ts` | `hasMissingRequiredDocuments` / `statusAfterQuestionnaire` (server-only) : pièces obligatoires manquantes → `awaiting_documents`, sinon `submitted` |
| `draft-reminders.ts` | `sendDraftReminders` (relance J+1 / J+3 des brouillons, cron quotidien), `unsubscribeFromDraftReminders` |
| `fedapay.ts` | `createFedaPayTransaction` (HTTP hors transaction SQL), `startRequestPayment` (montant = `request.totalAmount`), `syncPaymentWithFedaPay`, `processPaymentSuccess` (idempotent ; `PaymentAmountMismatchError` si le montant ≠ total figé) |
| `invoices.ts` | `issueInvoiceForPayment` (dans la transaction du paiement, idempotent), `issueMissingInvoices` (rattrapage du cron quotidien) |
| `invoice-format.ts` / `invoice-pdf.ts` | Numérotation, extraction de la TVA (`splitTaxExcluding` : hors frais légaux) ; PDF du reçu (pdf-lib) |
| `company-info.ts` | Coordonnées de LegalDoc BJ émettrice des reçus et taux de TVA (`COMPANY_*`, `INVOICE_VAT_RATE`) |
| `fedapay-webhook.ts` | Vérification HMAC de la signature webhook |
| `plans.ts` | **Pur** : offres d'abonnement, source unique des prix, des promesses (`features`) **et des droits** (`entitlements` : consultations par période, bibliothèque, priorité ; `rank`) ; `planIncludes`, `currentPeriod` (périodes de 30 jours) |
| `request-access.ts` | **Pur** (lot H, D9) : `canStaffAccessRequest`, `staffRequestScope` (condition SQL), `canStaffAssign`, `seesAllRequests` |
| `account-data.ts` | Server-only (lot H) : `collectAccountData` / `buildAccountExport` (ZIP `donnees.json` + fichiers, sans URL de blob ni id interne) |
| `account-deletion.ts` | Server-only (lot H) : `anonymizeUser` (partagée avec le cron de conservation), `findDeletionBlocker`, jeton de confirmation (`createDeletionToken`, empreinte SHA-256), `eraseAccountWithToken` |
| `entitlements.ts` | Server-only (lot G) : point unique « ce client a-t-il droit à X ? » — `getEntitlements` / `getActiveSubscription` / `getActivePlan`, `getConsultationQuota`, `prioritySql` (tri et indicateur du back-office) |
| `notifications.ts` | E-mails transactionnels (échappés, envoyés après commit) |
| `messages.ts` | Messagerie des demandes : fil, compteurs de non-lus, conversations, e-mail regroupé (`notifyMessageRecipient`, au plus un / 30 min) |
| `contact.ts` | Numéro WhatsApp et horaires d'assistance (`NEXT_PUBLIC_*`), lien `wa.me` |
| `uploads.ts` | Listes blanches (pièces client ; documents finaux + DOCX), propriété des blobs, magic bytes |
| `public-id.ts` | `publicIdSchema` / `parsePublicId` |
| `categories.ts` / `category-store.ts` | `CATEGORY_DOMAINS`, `resolveCategory` |
| `audit.ts` | `createAuditLog` |
| `logger.ts` | Logs JSON structurés (secrets masqués) : `logger.*` plutôt que `console.*` côté serveur |
| `alerts.ts` | `alertOps()` : log + e-mail à `ALERT_EMAIL` |

Les helpers serveur portent `import "server-only"`. Erreur serveur non gérée : journalisée par `instrumentation.ts` (`onRequestError`).

## Domaine métier

- **Rôles** : `client` (ses propres demandes), `agent` (traitement, back-office), `admin` (tout, y compris rôles et démarches).
- **Accès du personnel aux demandes** (D9, lot H) : un admin voit tout ; un agent voit les demandes qui lui sont assignées et la file « non assignées », jamais celles d'un autre agent (permission `requests.view.assigned`). **Toute** lecture ou action du back-office sur une demande passe par `lib/request-access.ts` (`staffRequestScope` dans les listes, `canStaffAccessRequest` sur une demande ; même réponse « introuvable » qu'une demande inexistante). Un agent ne s'assigne une demande qu'à lui-même ou la remet dans la file.
- **Données du compte** (lot H, APDP) : export ZIP depuis `/dashboard/donnees` (`/api/account/export`). Suppression : mot de passe (`auth.api.verifyPassword`) → lien e-mail valable 1 h (`account_deletion_request`) → clic sur `/compte/suppression` (jamais à l'ouverture). Refusée pour le personnel et tant qu'une demande est `awaiting_documents`, `submitted`, `in_review` ou `need_info`. Efface réponses et pièces, documents finaux, messages, actes, questions, entreprises (abonnements et obligations en cascade) et préférences, sauf demandes sous `legalHold` ; garde paiements, reçus et la demande elle-même (référence, montants) ; nom remplacé dans l'historique et le journal ; identité anonymisée par `anonymizeUser`. Blobs supprimés après commit.
- **Statuts d'une demande** : `draft → [awaiting_documents →] submitted → in_review → need_info ↔ submitted → completed | rejected`. `awaiting_documents` (« Pièces attendues », D1) : questionnaire payé (ou gratuit) mais pièces obligatoires de phase `documents` manquantes ; le client les dépose (`saveRequestDocuments`) → `submitted`. Le personnel peut en sortir vers `in_review` (pièces reçues autrement), `need_info` ou `rejected`.
- **Phases** (D1) : `questionnaire` (avant paiement, remplissable sans compte, jamais de fichier) et `documents` (après paiement). `effectivePhase` : un champ fichier est toujours en phase `documents`. `validateAnswers(..., { phase })` / `restrictToPhase` ne valident et ne renvoient que la phase demandée (les autres réponses alimentent toujours les conditions). Brouillon : phase `questionnaire` (les pièces déjà jointes sont conservées) ; « Infos requises » : tout le questionnaire ; dépôt des pièces : phase `documents`, nombre d'éléments des blocs figé.
- **Parcours sans compte** (`/services/[slug]/commencer`, lot C) : réponses dans `localStorage` (clé `ldb:questionnaire:<publicId démarche>`, 30 jours), compte ou connexion au récapitulatif, puis `createRequest` (revalidation complète) et paiement ; état local effacé après création. La vérification d'e-mail ramène sur la même page : le lien doit être ouvert dans le même navigateur.
- **Relances** : brouillons non payés de clients vérifiés, une fois à J+1 de la dernière activité puis deux jours après (au plus 2, brouillons de moins de 14 jours), réservées par mise à jour conditionnelle (`draftReminderCount`). Désinscription en un clic par jeton (`email_preference`, `/desinscription`, `List-Unsubscribe` + `List-Unsubscribe-Post`).
- **Livraison** : le personnel dépose les documents finaux (`app/actions/deliverables.ts`). Passer une demande à `completed` exige au moins un document non retiré, sauf « Terminée sans document » avec motif ; le dernier document d'une demande terminée ne peut pas être retiré. Le client est prévenu (`notifyDeliverableAvailable`) à la clôture avec documents ou à l'ajout sur une demande déjà terminée.
- **Actes générés** (lot E1, D6) : des modèles (`legal_template`, non publiés pour un usage interne) sont rattachés à une démarche avec une correspondance marqueur → champ/bloc (`document_type_template`). Le personnel génère les actes d'une demande soumise en **brouillon** (`request_act`, jamais visible du client), les relit et les modifie, puis les **publie** : le fichier est construit côté serveur depuis le texte relu et devient un document final (`insertDeliverable`). Jamais de livraison sans relecture. Valeur vide ou marqueur inconnu → `[Libellé]`, listé dans `missing` ; publication refusée tant qu'il en reste, sauf confirmation. Signature électronique : E2, reportée.
- **Messagerie** (`app/actions/messages.ts`) : client propriétaire ou personnel (2FA), fermée sur un brouillon, texte brut ≤ 5 000 caractères, 10 messages / 10 min. E-mail sans le contenu : au client pour un message du personnel, à l'agent assigné seulement pour un message du client.
- **Formules et frais légaux** (lot D, décisions D3/D4) : une démarche propose des formules (`document_offer` : honoraires, frais légaux forfaitaires `document_fee`, points inclus, délai) et des options (`document_option`, compatibles avec certaines formules). Un seul paiement FedaPay encaisse le tout ; les frais légaux sont reversés. Le client choisit par **clés** (`offer`, `options`) ; le serveur recalcule le montant avec `computePricing` et le **fige** sur la demande (`pricing`, `servicesAmount`, `optionsAmount`, `feesAmount`, `totalAmount`) via `applyRequestPricing`, tant que la demande est un brouillon non payé. Le paiement porte sur `totalAmount` ; un paiement approuvé d'un autre montant n'est pas validé. `document_type.price` n'est que le prix d'appel (« à partir de »), recalculé par `adminSaveOffers` : ne jamais s'en servir pour un montant à payer.
- **Paiement à la soumission** : une demande dont le total figé est > 0 reste `draft` (paymentStatus `pending`) jusqu'au paiement, puis passe `awaiting_documents` ou `submitted` (`statusAfterQuestionnaire`, dans la transaction du paiement). « Infos requises » ne redemande pas de paiement.
- **FedaPay** : `callback_url` = page de retour client ; le webhook se configure dans le tableau de bord FedaPay et fait foi (signature, montant, devise → `processPaymentSuccess` ou `markPaymentFailed`). Paiement simulé : `isSimulatedPaymentAllowed()` (sandbox, sans clé, hors production).
- **Reçus** (décision D2) : chaque paiement approuvé reçoit un reçu dans la **même transaction** que `processPaymentSuccess` (unicité sur `paymentId`, numéro `LDB-AAAA-NNNNNN` tiré de `invoice_counter` sans trou ni doublon, année à l'heure de Porto-Novo). Les montants encaissés sont TTC ; la TVA (`INVOICE_VAT_RATE`, 0 tant que l'assujettissement n'est pas confirmé) en est extraite. Une ligne par élément (honoraires de la formule, options, frais légaux) quand le détail figé correspond au montant payé ; la TVA ne porte pas sur les frais légaux. Client et émetteur sont figés dans le reçu (pièce comptable, conservée 10 ans même après anonymisation du compte). Colonnes e-MECeF (`mecefCode`, `mecefQrCode`, `mecefSignedAt`) prêtes, non utilisées.
- **Abonnement** : 30 jours par paiement, renouvellement manuel cumulatif, résiliation = `canceledAt` (fin à l'échéance).
- **Droits des abonnements** (lot G, D5) : lus **uniquement** via `lib/entitlements.ts`. Abonnement qui compte : `active` **et** `endDate` future (le cron peut ne pas être passé) ; plusieurs sociétés abonnées → la meilleure offre (`rank`). Chaque promesse de `PLANS[].features` correspond à un droit appliqué ; ne pas en ajouter sans le droit. Droits : bibliothèque complète (modèles `isFree = false`) ; **consultations** par période de 30 jours depuis `startDate` (Confort 1, Pro illimitées, sans abonnement 0 → refus avec lien vers `/abonnements`), contrôlées sous verrou consultatif dans `createLegalAdviceAction` ; **formalités incluses** : `document_offer.includedFromPlan` (offre minimale, les offres supérieures l'incluent), honoraires à 0 via `applyPlanToCatalog` (pages et `applyRequestPricing`), frais légaux et options toujours dus, `pricing.offer.includedBy` figé et repris sur le reçu ; **priorité** (Pro, Corporate) : demandes et consultations à traiter de ces clients en tête des files du back-office, badge « Prioritaire ».
- **Montants** : entiers en XOF, affichés avec `formatPrice`.
- **Questionnaire** (plan B) : étapes, blocs répétables, conditions `visibleIf` (sur un champ placé **avant**, jamais un fichier ; profondeur 3, 10 règles). Un champ masqué compte comme vide et sa valeur est **ignorée et non enregistrée** par le serveur. Client et serveur utilisent les mêmes fonctions (`form-logic`, `request-schema`) : ne pas dupliquer une règle de validation dans un composant. Téléphone stocké `+229XXXXXXXXXX` (10 chiffres). La sauvegarde automatique (`saveDraftStepAction`) ne touche qu'aux brouillons et n'exige pas les champs obligatoires ; la soumission revalide tout.
- **Catalogue et confiance** (lot F) : catégories du catalogue en base, ordonnées par `CATALOG_SECTIONS`. Contenu des pages démarches édité par un admin (`adminSaveServiceContent`). Preuves de confiance **réelles uniquement** : témoignage publié seulement avec la date et la preuve du consentement écrit de son auteur (suppression définitive au retrait du consentement) ; indicateurs (dossiers terminés, délai moyen) calculés en base et masqués sous `TRUST_STATS_MIN_SAMPLE` dossiers ; aucune section affichée sans contenu réel. Ne jamais inventer un chiffre, un avis ou un membre de l'équipe.
- **Rétention** : voir [`app/api/CLAUDE.md`](../app/api/CLAUDE.md) (crons).
- Évolutions prévues et décisions D1–D9 : `docs/PLAN_EXECUTION_LEGALSTART.md`.

## Variables d'environnement

Modèle : `.env.exemple` (ne jamais commiter `.env`).

- Indispensables : `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL` (callback FedaPay), `BLOB_READ_WRITE_TOKEN`, `FEDAPAY_ENVIRONMENT` (`sandbox` | `live`), `FEDAPAY_WEBHOOK_SECRET`, `CRON_SECRET`.
- Indispensables en production : `RESEND_API_KEY`, `EMAIL_FROM`. Sans `RESEND_API_KEY`, les e-mails sont écrits dans la console du serveur avec leurs liens.
- Facultatives : `FEDAPAY_SECRET_KEY` (obligatoire en `live`), `ALERT_EMAIL`, `STAFF_2FA_OPTIONAL=true` (dev uniquement).
- Reçus (facultatives, à renseigner en production) : `COMPANY_LEGAL_NAME`, `COMPANY_RCCM`, `COMPANY_IFU`, `COMPANY_ADDRESS`, `COMPANY_EMAIL`, `COMPANY_PHONE`, `INVOICE_VAT_RATE` (entier, %).
- Référencement (facultative) : `GOOGLE_SITE_VERIFICATION` (Search Console). `NEXT_PUBLIC_APP_URL` sert aussi d'URL canonique (`metadataBase`, sitemap, JSON-LD).
- Assistance (D8, publiques, lues au build) : `NEXT_PUBLIC_WHATSAPP_NUMBER` (vide = bouton WhatsApp masqué), `NEXT_PUBLIC_SUPPORT_HOURS`.
- Lues seulement par `pnpm admin:create` : `ADMIN_MAIL`, `ADMIN_PASS`, `ADMIN_NAME`. Non lue : `BLOB_STORE_ID`.

## Pièges

- Dépendance transitive `zod` de `@vercel/blob` forcée en `^4.6.6` via `overrides` dans `pnpm-workspace.yaml`.
