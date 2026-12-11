# lib/db — Base de données (Drizzle ORM + PostgreSQL)

Chargé quand on touche au schéma, aux requêtes ou au seed. Fichiers : `index.ts` (pool + drizzle), `schema.ts`, `seed.ts`. Les migrations sont dans `drizzle/`.

## Changement de schéma

1. Modifier `lib/db/schema.ts`.
2. `pnpm db:generate` → **relire le SQL** généré.
3. `pnpm db:migrate` (jamais `db:push` sur une base partagée).
4. Commiter le SQL **et** le snapshot de `drizzle/`.

- Nouvelles FK/CHECK sur des tables existantes : `NOT VALID` dans la migration, puis validation séparée.
- Toute nouvelle table exposée reçoit `publicId: uuid("publicId").notNull().defaultRandom().unique()`. L'id interne (`serial`) ne sort pas du serveur ; dans les requêtes de liste, `id` contient le `publicId`.
- Les colonnes des tables Better Auth restent en camelCase (imposé par Better Auth ; `lib/auth.ts` utilise un pool `pg` brut, pas l'adaptateur Drizzle).

## Écritures et requêtes

- Écriture dans plusieurs tables → `db.transaction`. Aucun appel HTTP externe dans une transaction.
- `updatedAt: new Date()` à la main (pas de `$onUpdate`).
- Préférer une requête agrégée ou un `JOIN` à des requêtes en boucle ; paralléliser les requêtes indépendantes avec `Promise.all`.
- Montants : entiers en **XOF**, sans centimes.

## Modèle

- Démarche (`document_type`) → étapes (`document_step`) → blocs répétables (`document_field_group`, `minItems`/`maxItems` ≤ 50) → champs (`document_field`, `stepId`/`groupId` nullables, `visibleIf` jsonb, `phase`) ; réponses dans `request_value`, historique dans `request_event`.
- `request_value.itemIndex` : rang de l'élément pour un champ de bloc, `null` sinon ; unicité `(requestId, fieldId, itemIndex)` en `NULLS NOT DISTINCT`. `request.lastStepId` (sans clé étrangère) : étape où reprendre un brouillon.
- `document_field.options` : `jsonb` (`string[]`), seulement pour `select`, `radio`, `multiselect` (`fieldTypeHasOptions`).
- Un champ sans étape tombe dans l'étape virtuelle « Informations » (`DEFAULT_STEP_KEY`).
- **Ne jamais supprimer un `document_field` utilisé par des demandes** : l'archiver (`archived = true`). Même règle pour étapes et blocs retirés encore référencés. Les formulaires ne lisent que les éléments non archivés ; charger une démarche avec `loadFormDefinition` (`lib/questionnaire.ts`).
- Catégories : table `category` avec un `domain` (`CATEGORY_DOMAINS`, `lib/categories.ts`). Les contenus stockent `categoryId` **et** une copie texte `category`.
- Articles : suppression = archivage (`archivedAt`) ; toute lecture ou écriture filtre `archivedAt IS NULL`.
- Reçus : `invoice` (un par paiement approuvé, `paymentId` unique, suppression en cascade avec le paiement) et `invoice_counter` (`year`, `last`), incrémenté par `INSERT … ON CONFLICT DO UPDATE` dans la transaction du paiement. Ne jamais modifier un reçu émis ni réutiliser un numéro.
- Messages d'une demande : `request_message` (texte brut ≤ 5 000, `authorRole`, `readByClientAt` / `readByStaffAt`, `attachments` réservé) ; `request_message_notification` (dernier e-mail par demande et destinataire). Dans un `sql` brut, ne pas passer un `Date` en paramètre pour comparer à une colonne `timestamp` (envoyé avec le décalage local) : comparer en SQL ou via les opérateurs Drizzle.
- Statut `awaiting_documents` (CHECK `request_status_check`). Relances : `request.draftReminderCount` / `draftReminderSentAt` (ne pas toucher `updatedAt`, qui mesure l'activité du client). `email_preference` (clé `userId`, cascade) : `unsubscribeToken` (jeton des liens de désinscription, jamais l'id du compte), `draftRemindersOptOutAt`.
- Formules (lot D) : `document_offer` (clé unique par démarche parmi les non archivées ; une formule retirée mais choisie par une demande est **archivée**), `document_fee` (frais légaux d'une formule, réécrits à chaque enregistrement), `document_option` (`offerKeys` jsonb, vide = toutes). Sur `request` : `offerId`, `pricing` (jsonb `PricingSnapshot`, copie figée), `servicesAmount` / `optionsAmount` / `feesAmount` / `totalAmount` (CHECK `request_amounts_check`). Ne jamais écrire ces colonnes à la main : passer par `applyRequestPricing` (`lib/offers.ts`). `document_type.price` = prix d'appel dérivé. `document_offer.includedFromPlan` (lot G, CHECK sur les offres de `lib/plans.ts`) : honoraires offerts aux abonnés de cette offre et des offres supérieures.
- Actes (lot E1) : `document_type_template` (démarche × modèle unique, `mapping` jsonb marqueur → clé de champ ou de bloc, `bloc.marqueur` dans un bloc, `format` `docx` | `pdf`, `active`, `sortOrder` ; suppression du modèle `restrict`) et `request_act` (brouillon `draft` puis `published`, `content` texte brut, `missing` jsonb, `deliverableId` une fois publié ; un seul brouillon par modèle et demande, index unique partiel). Un acte publié ne se modifie plus.
- Pages démarches (lot F2) : sur `document_type`, `tagline`, `delayLabel`, `includes` (jsonb `string[]`), `steps` (jsonb `{ title, text }[]`), `faq` (jsonb `{ question, answer }[]`), `seoTitle`, `seoDescription`, `sortOrder` (ordre dans la catégorie) ; validés par `serviceContentSchema` (`lib/service-content.ts`).
- Confiance (lot F3) : `testimonial` (`consentAt` et `consentProof` obligatoires, `published` faux par défaut, `documentTypeId` facultatif en `set null`) et `team_member` (`published` faux par défaut). Suppression réelle (pas d'archivage).
- Suppression de compte (lot H) : `account_deletion_request` (clé `userId`, cascade ; `tokenHash` SHA-256 unique, `expiresAt` 1 h). Jamais le jeton en clair.
- Seed : catalogue de démonstration dans `seed-catalog.ts` (montants et pièces indicatifs, à valider par un juriste).
- Documents finaux d'une demande : `request_deliverable` (déposés par le personnel). Retrait = archivage (`archivedAt`, `archivedBy`) ; le client ne lit que les non archivés. Seule la tâche de conservation supprime ligne et blob.

## Commandes

```bash
pnpm db:generate
pnpm db:migrate
pnpm db:seed                 # données de démonstration (lit .env)
pnpm admin:create [email] [motDePasse] [nom]
```
