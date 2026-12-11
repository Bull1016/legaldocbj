# Plan d'exécution — Rapprocher LegalDoc BJ du modèle Legalstart

> Rédigé le 09/12/2026, après l'audit technique (`docs/AUDIT.md`, phases 0 à 3 réalisées).
> L'audit a rendu la plateforme **sûre et fiable** ; ce plan la rend **complète comme produit** : le client doit pouvoir aller seul de la découverte d'une démarche jusqu'au document final, comme sur Legalstart.

## Sommaire

1. [Constat](#1-constat)
2. [Décisions métier à prendre avant de coder](#2-décisions-métier-à-prendre-avant-de-coder)
3. [Vue d'ensemble des lots](#3-vue-densemble-des-lots)
4. [Lot A — Boucler le service](#lot-a--boucler-le-service)
5. [Lot B — Moteur de questionnaire](#lot-b--moteur-de-questionnaire)
6. [Lot C — Parcours sans compte et conversion](#lot-c--parcours-sans-compte-et-conversion)
7. [Lot D — Formules, options et frais légaux](#lot-d--formules-options-et-frais-légaux)
8. [Lot E — Génération des actes et signature](#lot-e--génération-des-actes-et-signature)
9. [Lot F — Catalogue, pages démarches et référencement](#lot-f--catalogue-pages-démarches-et-référencement)
10. [Lot G — Droits réels des abonnements](#lot-g--droits-réels-des-abonnements)
11. [Lot H — Conformité APDP et dette restante](#lot-h--conformité-apdp-et-dette-restante)
12. [Définition de « terminé » (commune à tous les lots)](#12-définition-de--terminé--commune-à-tous-les-lots)
13. [Suivi](#13-suivi)

---

## 1. Constat

| # | Écart avec Legalstart | Gravité |
|---|---|---|
| 1 | L'agent ne peut **pas livrer de document final** au client : « Terminée » ne donne rien au client | 🔴 bloquant |
| 2 | Formulaire **plat sur une page** : ni étapes, ni conditions, ni blocs répétables (associés), types de champs limités | 🔴 bloquant pour les sociétés |
| 3 | Compte **obligatoire avant** de commencer ; quiz et simulateur renvoient vers `/dashboard` | 🟠 conversion |
| 4 | Un **prix unique** par démarche ; pas de formules, d'options, de frais légaux séparés ; **aucune facture** | 🟠 |
| 5 | Catalogue de **2 démarches** seulement | 🟠 |
| 6 | Les réponses ne **génèrent aucun acte** (statuts, PV…) | 🟡 |
| 7 | Pas de **messagerie** client ↔ juriste, pas de rendez-vous, pas de WhatsApp | 🟡 |
| 8 | Pas de **signature électronique** | 🟡 |
| 9 | Les offres d'abonnement **promettent** des droits non appliqués (consultations, formalités illimitées, support 4 h) | 🟠 risque juridique |
| 10 | Pages démarches pauvres, pas de `sitemap`/`robots`/JSON-LD, pas de preuves de confiance | 🟡 |
| 11 | Pas d'export ni de suppression de compte (APDP), restes de l'audit | 🟡 |

**Briques déjà disponibles à réutiliser** : téléversement client Vercel Blob (`/api/uploads`, `lib/uploads.ts`), route de téléchargement authentifiée et journalisée (`/api/documents/[id]`), `docx` et `pdf-lib` (déjà en dépendances, utilisés par `lib/template-documents.ts`), e-mails transactionnels (`lib/notifications.ts`), paiement idempotent (`processPaymentSuccess`), catégories (`content_category`), cron quotidien.

---

## 2. Décisions métier (tranchées le 2026-12-09)

Chaque lot indique les décisions dont il dépend. Les points marqués « à fournir » ne bloquent pas le code : ils sont rendus configurables.

| # | Question | Décision | Bloque |
|---|---|---|---|
| D1 | Pièces justificatives **avant** ou **après** le paiement ? | ✅ **Après** : questionnaire → compte → paiement → pièces. Nouveau statut `awaiting_documents`. | B, C |
| D2 | Facturation : **reçu** ou **facture normalisée e-MECeF** (DGI) ? Assujettie à la TVA (18 %) ? | ✅ **Reçu PDF en V1**, modèle de données prêt pour e-MECeF (TVA, code MECeF, QR code nullable). Assujettissement **à confirmer par le comptable** ; intégration e-MECeF dès confirmation. | A2 |
| D3 | Frais légaux : forfait ou calculés selon le capital ? | ✅ **Forfait fixe par formule en V1**, calcul selon le capital en V2 (logique du simulateur). | D |
| D4 | Frais légaux encaissés par LegalDoc BJ ou payés par le client ? | ✅ **Encaissés** : un seul paiement FedaPay, honoraires et frais légaux affichés séparément, puis reversés. | D, A2 |
| D5 | Abonnements : appliquer ou réduire les promesses ? | ✅ **Appliquer** le quota de consultations, les formalités incluses / la remise et la priorité ; **retirer « support 4 h »** tant qu'il n'est pas mesuré. | G |
| D6 | Signature électronique ? | ✅ **Reportée (E2)**. V1 : actes générés à imprimer, signer et téléverser. | E |
| D7 | Liste et ordre des nouvelles démarches | ✅ **Ordre F1** : Créer, puis Modifier, Gérer, Fermer, Protéger, Particuliers. Champs et pièces validés par un juriste avant publication. | F |
| D8 | Numéro WhatsApp et horaires d'assistance | ✅ **Configurable**, valeurs **à fournir** : variables d'environnement (numéro, horaires) ; bouton WhatsApp masqué tant que le numéro est vide. | A3 |
| D9 | Les agents voient toutes les demandes ou seulement les leurs ? | ✅ **Assignées + file « non assignées »** (permission `requests.view.assigned`) ; les admins voient tout. | H |

**Reste à obtenir** : confirmation TVA / e-MECeF (comptable, D2), numéro WhatsApp et horaires (D8), juriste désigné pour valider le catalogue (D7).

---

## 3. Vue d'ensemble des lots

```
A (livraison, facture, messagerie) ──┐
                                     ├──► E (génération d'actes → livrables)
B (moteur de questionnaire) ──► C (sans compte) ──► F (catalogue)
                 └──► D (formules et frais) ──► G (droits abonnements)
H (conformité, dette) : indépendant, à glisser entre deux lots
```

| Lot | Contenu | Charge estimée | Dépend de |
|---|---|---|---|
| **A** | Livrables, factures, messagerie, WhatsApp | 6–8 j | D2, D8 |
| **B** | Étapes, conditions, blocs répétables, nouveaux types, sauvegarde auto | 10–12 j | D1 |
| **C** | Questionnaire sans compte, pièces après paiement, relance | 5–6 j | B, D1 |
| **D** | Formules, options, frais légaux, montant figé sur la demande | 5–6 j | D3, D4 |
| **E** | Génération d'actes depuis les réponses (+ signature en E2) | 6–8 j | A1, B, D6 |
| **F** | Nouvelles démarches, pages démarches riches, accueil, SEO | 6–8 j + contenu juridique | B, D, D7 |
| **G** | Droits réels des abonnements | 3–4 j | D, D5 |
| **H** | Export / suppression de compte, confidentialité, restes de l'audit | 3–4 j | D9 |

Ordre conseillé : **A1 → B → C → D → A2 → F → E → G**, avec A3 et H en parallèle quand une personne est disponible. Une PR par sous-lot (A1, A2, …) vers `dev`.

---

## Lot A — Boucler le service

### A1. Livraison des documents finaux 🔴 — 🚧 réalisé sur `dev` (commit `542d66f`), PR à ouvrir

**Objectif** : l'agent dépose un ou plusieurs documents (statuts, RCCM, casier…) que le client télécharge depuis son espace.

**Données** — nouvelle table `request_deliverable` :
`id`, `publicId` (uuid), `requestId` (FK cascade), `label` (ex. « Extrait RCCM »), `fileUrl`, `fileName`, `contentType`, `size`, `uploadedBy` (FK user), `createdAt`, `archivedAt` (retrait = archivage, jamais de suppression silencieuse).

**Tâches**
- `/api/uploads` : autoriser le personnel à téléverser sous un préfixe dédié `deliverables/{requestPublicId}/` (liste blanche PDF/images/DOCX, magic bytes revérifiés) ; le client garde son préfixe actuel.
- Action `addDeliverableAction` / `archiveDeliverableAction` (`requireStaff`, Zod, `db.transaction`, `createAuditLog`, `request_event` de type `deliverable_added`).
- `/api/documents/[id]` : servir aussi les livrables (propriétaire de la demande ou personnel), `attachment`, journalisé.
- Back-office `/admin/demandes/[id]` : bloc « Documents à livrer » (dépôt, libellé, retrait).
- Espace client `/dashboard/demandes/[id]` : bloc « Vos documents » mis en avant quand la demande est terminée.
- Transition vers `completed` : refusée sans au moins un livrable, sauf case « Terminée sans document » avec motif obligatoire.
- E-mail `notifyDeliverableAvailable` (après commit) avec lien vers la demande.
- Cron de rétention : inclure les livrables dans la purge à 5 ans (hors `legalHold`).

**Tests** : intégration (client étranger refusé au téléchargement, agent autorisé, transition `completed` sans livrable refusée, audit écrit) ; E2E : agent dépose → client télécharge.

**Réalisation (09/12/2026)**

Toutes les tâches ci-dessus sont faites. Fichiers principaux : `lib/db/schema.ts` + `drizzle/0001_request_deliverable.sql`, `lib/uploads.ts`, `app/api/uploads/route.ts`, `app/actions/deliverables.ts`, `app/actions/admin.ts` (`adminUpdateRequestStatus`), `app/api/documents/[id]/route.ts`, `app/api/cron/data-retention/route.ts`, `lib/notifications.ts`, `components/request-deliverables-admin.tsx`, `components/request-admin-controls.tsx`, pages `admin/demandes/[id]` et `dashboard/demandes/[id]`.

Écarts et précisions par rapport au plan :
- Colonne en plus : `archivedBy` (FK user, qui a retiré le document).
- Événements de demande : `deliverable_added` **et** `deliverable_archived` ; audit `DELIVERABLE_ADDED`, `DELIVERABLE_ARCHIVED`, `DELIVERABLE_ACCESSED`.
- Dépôt fermé sur un brouillon client ou une demande rejetée.
- Le dernier document d'une demande terminée ne peut pas être retiré : déposer d'abord le remplaçant.
- Un document retiré n'est plus servi au client ; le personnel peut encore le télécharger (historique).
- Le client voit les documents dès leur dépôt, mais l'e-mail `notifyDeliverableAvailable` ne part qu'au passage à « Terminée » avec documents (il remplace alors l'e-mail de statut) ou à l'ajout sur une demande déjà terminée : pas un e-mail par document.
- « Terminée sans document » : interrupteur dans le formulaire de statut, motif d'au moins 5 caractères, recopié dans l'historique (« Terminée sans document : … »).
- Verrou `FOR UPDATE` sur la demande dans le changement de statut et le retrait, pour qu'une clôture et un retrait simultanés ne laissent pas une demande terminée sans document.

Tests :
- Unitaires (`tests/unit/uploads.test.ts`) : chemins `deliverables/…`, types DOCX.
- Intégration (`tests/integration/deliverables.test.ts`, 26 cas) : dépôt, refus client / autre demande / mauvais contenu / brouillon, DOCX accepté, règle de clôture, retrait, téléchargement (propriétaire, intrus, agent, document retiré), jeton de téléversement, purge à 5 ans avec `legalHold`. Vercel Blob simulé.
- E2E (`tests/e2e/deliverables.spec.ts`) : règle de clôture et bloc « Vos documents ». Le dépôt réel d'un fichier n'est pas couvert en E2E (`BLOB_READ_WRITE_TOKEN` vide).

Reste à faire avant de cocher ✅ :
- [ ] Appliquer la migration `0001_request_deliverable` sur la base de développement puis de production (`pnpm db:migrate`).
- [ ] Ouvrir la PR `dev` → `main` et obtenir une CI verte (dont l'E2E, non lancé en local faute de navigateurs Playwright).
- [ ] E2E « agent dépose → client télécharge » avec un jeton Vercel Blob de test.

### A2. Factures et reçus — 🚧 réalisé sur `dev`, PR à ouvrir

**Objectif** : un document de paiement téléchargeable pour chaque paiement approuvé (demande ou abonnement).

**Données** — table `invoice` : `publicId`, `number` (unique, séquentiel par année : `LDB-2026-000123`), `paymentId` (unique), instantané client (nom, e-mail, entreprise, IFU), `lines` (jsonb : honoraires, frais légaux, options), `subtotal`, `taxAmount`, `total`, `issuedAt`. Table `invoice_counter (year, last)` verrouillée par `SELECT … FOR UPDATE`.

**Tâches**
- Création dans `processPaymentSuccess`, **dans la même transaction**, idempotente (unicité sur `paymentId`).
- Coordonnées de l'émetteur (raison sociale, RCCM, IFU, adresse) dans `lib/company-info.ts` alimenté par variables d'environnement (à ajouter à `.env.exemple`).
- PDF généré côté serveur avec `pdf-lib` à la demande (`/api/invoices/[publicId]`), propriétaire ou admin.
- Liste « Mes factures » dans `/dashboard/abonnement` et sur chaque demande payée ; colonne facture dans le back-office.
- Si D2 = e-MECeF : appel de l'API DGI **hors transaction**, stocker le code MECeF et le QR code, file de reprise en cas d'échec (cron).

**Tests** : numérotation sans trou ni doublon en concurrence, idempotence du webhook rejoué, accès refusé à un autre client.

**Réalisation (09/12/2026)**

Fichiers principaux : `lib/db/schema.ts` + `drizzle/0002_invoice.sql`, `lib/invoices.ts`, `lib/invoice-format.ts`, `lib/invoice-pdf.ts`, `lib/company-info.ts`, `lib/fedapay.ts` (`processPaymentSuccess`), `app/api/invoices/[id]/route.ts`, `app/api/cron/daily/route.ts`, `lib/queries.ts`, `lib/admin-queries.ts`, pages `dashboard/abonnement`, `dashboard/demandes/[id]`, `admin/demandes` et `admin/demandes/[id]`.

Écarts et précisions par rapport au plan :
- Document intitulé **« Reçu »** (D2 V1) ; table `invoice` comme prévu. Pied de page : « ne constitue pas une facture normalisée e-MECeF » tant que `mecefCode` est vide.
- Colonnes en plus : `requestId` / `subscriptionId` (liens directs), `customerAddress`, `issuer` (jsonb, coordonnées de l'émetteur figées à l'émission), `taxRate`, `currency`, `paymentReference`, `paymentMode`, `paidAt`, `mecefSignedAt`.
- Compteur : `INSERT … ON CONFLICT (year) DO UPDATE SET last = last + 1 RETURNING` dans la transaction du paiement (verrou de ligne équivalent au `SELECT … FOR UPDATE`, et sûr pour le premier numéro de l'année). Année calculée à l'heure de Porto-Novo.
- Montants TTC : `total` = montant encaissé ; avec `INVOICE_VAT_RATE` > 0, la TVA en est extraite (arrondi au franc). Taux à 0 en attendant le comptable.
- Une ligne par reçu pour l'instant (« Honoraires – démarche (demande réf.) » ou « Abonnement – 30 jours ») ; le détail honoraires / frais légaux / options viendra avec le lot D.
- Accès au PDF : client payeur **ou personnel** (agents compris, pour la colonne du back-office) ; 404 pour un autre client. Journalisé `INVOICE_ACCESSED`.
- Rattrapage : la tâche quotidienne émet les reçus manquants des paiements déjà approuvés (`issueMissingInvoices`), donc les paiements antérieurs à A2 reçoivent leur reçu au premier passage du cron.
- Rétention : le reçu est supprimé avec son paiement (cascade) au bout de 10 ans, sauf `legalHold`. Il garde son instantané client même après anonymisation du compte (pièce comptable).
- Pas d'e-mail dédié : l'e-mail de confirmation de paiement reste inchangé (le reçu est dans l'espace client).
- e-MECeF non branché (D2 en attente) : colonnes prêtes, ni appel DGI ni file de reprise.

Tests :
- Unitaires (`tests/unit/invoices.test.ts`) : format du numéro, année au fuseau du Bénin, extraction de la TVA, génération du PDF (caractères hors police).
- Intégration (`tests/integration/invoices.test.ts`, 12 cas) : émission et instantané, webhook rejoué, montant incohérent sans numéro consommé, 8 paiements validés deux fois en parallèle → numéros 1 à 8 sans trou ni doublon, reçu d'abonnement, TVA, téléchargement (payeur, intrus, visiteur, agent, id invalide), « Mes reçus », rattrapage du cron, purge à 10 ans avec `legalHold`.
- E2E (`tests/e2e/request-flow.spec.ts`) : lien du reçu après paiement simulé, PDF servi, liste « Mes reçus ». Non lancé en local (navigateurs Playwright absents) ; parcours vérifié à la main dans le navigateur sur une base locale.

Reste à faire avant de cocher ✅ :
- [ ] Appliquer la migration `0002_invoice` (`pnpm db:migrate`), puis laisser passer le cron quotidien pour émettre les reçus des paiements existants.
- [ ] Renseigner `COMPANY_*` en production ; confirmer la TVA avec le comptable (`INVOICE_VAT_RATE`).
- [ ] Ouvrir la PR et obtenir une CI verte (dont l'E2E).
- [ ] e-MECeF dès confirmation de D2 : appel DGI hors transaction, file de reprise (cron).

### A3. Messagerie et contact — 🚧 réalisé sur `dev`, PR à ouvrir

**Données** — table `request_message` : `publicId`, `requestId`, `authorId`, `authorRole`, `body` (texte brut, 5 000 caractères max), `attachments` (jsonb de blobs vérifiés), `readByClientAt`, `readByStaffAt`, `createdAt`.

**Tâches**
- Actions `sendRequestMessageAction` (client propriétaire ou personnel), `markMessagesReadAction`.
- Fil de discussion sur les pages demande (client et back-office), compteur de non-lus dans la navigation.
- E-mail de notification regroupé (au plus un toutes les 30 min par demande et destinataire).
- Bouton WhatsApp (`NEXT_PUBLIC_WHATSAPP_NUMBER`, lien `wa.me` sans donnée personnelle dans l'URL) dans l'en-tête, le pied de page et les pages démarches.
- Option ultérieure : demande de rappel téléphonique (créneau souhaité) rattachée à un conseil juridique.

**Tests** : un client ne lit ni n'écrit dans la demande d'un autre ; message vide ou trop long refusé.

**Réalisation (09/12/2026)**

Fichiers principaux : `lib/db/schema.ts` + `drizzle/0003_request_message.sql`, `lib/messages.ts`, `app/actions/messages.ts`, `lib/notifications.ts` (`notifyNewRequestMessage`), `components/request-messages.tsx`, `components/conversation-list.tsx`, `components/nav-badges.tsx`, pages `dashboard/messages`, `admin/messages`, `dashboard/demandes/[id]`, `admin/demandes/[id]`, layouts `dashboard` et `admin` ; `lib/contact.ts`, `components/whatsapp-button.tsx`, `components/site-footer.tsx`, `components/site-header.tsx`, `services/[slug]` ; `app/api/cron/data-retention/route.ts`.

Écarts et précisions par rapport au plan :
- Pas de colonne `authorName` : le nom est relu dans `user` (rien de figé après anonymisation). `authorRole` vaut `client`, `agent` ou `admin` au moment de l'envoi.
- `attachments` créée (jsonb, `[]`) mais **pas de pièces jointes en V1** : les pièces passent toujours par le formulaire de la demande.
- L'auteur marque son côté comme lu à l'envoi ; répondre marque aussi comme lus les messages de l'autre partie. Le `readByStaffAt` est partagé par tout le personnel.
- Messagerie fermée sur un brouillon (pas encore transmis au personnel), ouverte sur tous les autres statuts, terminée et rejetée compris.
- Anti-abus : 10 messages au plus par auteur et par demande sur 10 minutes.
- E-mail regroupé : table `request_message_notification` (demande, destinataire, `lastSentAt`), créneau réservé par `INSERT … ON CONFLICT … WHERE` (atomique) ; l'e-mail donne le nombre de non-lus, **jamais le contenu**. Message du personnel → client ; message du client → **agent assigné seulement** (aucun e-mail si la demande n'est pas assignée : elle apparaît dans « Messages clients »).
- Navigation : entrée « Messages » (client) et « Messages clients » (back-office) avec pastille de non-lus ; pages de liste des conversations.
- Pas de `createAuditLog` ni de `request_event` par message (le fil est lui-même l'historique).
- WhatsApp : `NEXT_PUBLIC_WHATSAPP_NUMBER` normalisé (8 à 15 chiffres, sinon bouton masqué), `NEXT_PUBLIC_SUPPORT_HOURS` affiché à côté ; texte prérempli générique ou nom public de la démarche. Bouton dans l'en-tête, le pied de page (nouveau composant `SiteFooter`, utilisé sur l'accueil) et la page démarche. Variables lues au build : redéployer après modification.
- Rétention : messages des demandes clôturées depuis 5 ans supprimés (même règle que les pièces, sauf `legalHold`).
- Demande de rappel téléphonique : non faite (option ultérieure).

Tests :
- Unitaires (`tests/unit/contact.test.ts`) : normalisation du numéro, lien `wa.me` sans donnée personnelle.
- Intégration (`tests/integration/messages.test.ts`, 17 cas) : envoi client et personnel, intrus / visiteur / agent sans 2FA refusés, message vide ou trop long, brouillon fermé, limite d'envoi, lecture (et refus pour un autre client), compteurs et conversations, e-mails regroupés (30 min, agent assigné seulement), réservation du créneau en concurrence, purge à 5 ans avec `legalHold`.
- E2E (`tests/e2e/messages.spec.ts`) : client écrit → personnel voit le non-lu et répond → client lit. Non lancé en local (navigateurs Playwright absents) ; parcours vérifié à la main sur une base locale (envoi, pastille, réponse, e-mail en console, bouton WhatsApp).

Reste à faire avant de cocher ✅ :
- [ ] Appliquer la migration `0003_request_message` (`pnpm db:migrate`).
- [ ] Renseigner `NEXT_PUBLIC_WHATSAPP_NUMBER` et `NEXT_PUBLIC_SUPPORT_HOURS` (D8) puis redéployer.
- [ ] Ouvrir la PR et obtenir une CI verte (dont l'E2E).
- [ ] Plus tard : pièces jointes dans les messages, demande de rappel téléphonique.

---

## Lot B — Moteur de questionnaire

> 🚧 Réalisé sur `dev`, PR à ouvrir (détails en fin de lot).

**Objectif** : des questionnaires en plusieurs étapes, avec conditions et blocs répétables, capables de décrire une création de société (N associés, gérant associé ou non, apports en numéraire ou en nature…).

### B1. Modèle de données

- Table `document_step` : `documentTypeId`, `title`, `description`, `sortOrder`. Un champ sans étape tombe dans une étape par défaut « Informations » (compatibilité avec l'existant).
- Table `document_field_group` : `documentTypeId`, `stepId`, `key`, `label`, `itemLabel` (« Associé »), `minItems`, `maxItems`.
- `document_field` : ajouter `stepId`, `groupId` (nullable), `visibleIf` (jsonb), `phase` (`questionnaire` | `documents`, voir D1), `placeholder`.
- `request_value` : ajouter `itemIndex` (nullable) ; unicité `(requestId, fieldId, itemIndex)`.
- Nouveaux types : `email`, `phone` (format béninois +229 sur 10 chiffres), `checkbox`, `radio`, `multiselect`, `amount` (XOF entier). Mettre à jour `FIELD_TYPES` et la contrainte CHECK (`NOT VALID` puis validation séparée).
- Condition `visibleIf` : `{ fieldKey, operator: "equals" | "notEquals" | "in" | "filled" | "gte" | "lte", value }`, combinables par `all` / `any`.

### B2. Logique partagée

- `lib/form-logic.ts` (pur, sans dépendance serveur) : visibilité d'un champ, champs requis effectifs, nombre d'éléments d'un groupe. Utilisé **à l'identique** par le client et le serveur.
- `lib/request-schema.ts` : construit le schéma Zod d'une démarche à partir de ses champs ; les valeurs de champs masqués sont **ignorées côté serveur**, jamais enregistrées.

### B3. Interface client

- `components/request-wizard/` : barre de progression, une étape par écran, boutons précédent/suivant, validation par étape, récapitulatif final modifiable.
- Groupes répétables : « Ajouter un associé », suppression, minimum et maximum respectés.
- **Sauvegarde automatique** du brouillon à chaque changement d'étape (`saveDraftStepAction`), reprise là où le client s'était arrêté.
- Boutons désactivés tant que `useHydrated()` est faux.

### B4. Back-office

- `demarche-fields-editor` : gestion des étapes (glisser-déposer de l'ordre), des groupes, des conditions (éditeur guidé : « Afficher si [champ] [opérateur] [valeur] »), prévisualisation du questionnaire.
- `/admin/demandes/[id]` : affichage par étape, groupes en tableaux (« Associé 1, 2… »).

**Tests** : unitaires exhaustifs sur `form-logic` et `request-schema` ; intégration (valeur d'un champ masqué ignorée, groupe sous le minimum refusé, `itemIndex` hors limites refusé, champ d'une autre démarche refusé) ; E2E création de SARL à 2 associés.

**Migration des données** : les démarches existantes reçoivent une étape par défaut ; aucune demande existante n'est modifiée.

**Réalisation (10/12/2026)**

Fichiers principaux : `lib/db/schema.ts` + `drizzle/0004_questionnaire_engine.sql` (contraintes `NOT VALID` + migration des données) et `drizzle/0005_validate_questionnaire_constraints.sql` ; `lib/form-logic.ts`, `lib/request-schema.ts`, `lib/request-answers.ts`, `lib/questionnaire-rules.ts` (purs, partagés client/serveur) ; `lib/questionnaire.ts` (`loadFormDefinition`, server-only) ; `app/actions/requests.ts` (réécrit), `app/actions/questionnaire.ts` (`adminSaveQuestionnaire`) ; `components/request-wizard/`, `components/questionnaire-editor/`, `components/request-answers-view.tsx`, `components/ui/checkbox.tsx` ; pages `dashboard/nouvelle-demande`, `dashboard/demandes/[id]` (+ `modifier`), `admin/demandes/[id]`, `admin/demarches/[id]/champs`, `services/[slug]` ; `lib/db/seed.ts` (questionnaire SARL de démonstration). Supprimés : `components/request-form.tsx`, `components/demarche-fields-editor.tsx` (remplacés par l'assistant et l'éditeur).

Écarts et précisions par rapport au plan :
- Types de champs : `text`, `textarea`, `email`, `phone`, `date`, `number`, `amount`, `select`, `radio`, `multiselect`, `checkbox`, `file`. Valeurs stockées en texte : case cochée `"true"`, choix multiples en tableau JSON, téléphone normalisé `+229XXXXXXXXXX`, montant entier XOF.
- `visibleIf` aussi sur les **groupes**. Limites : profondeur 3, 10 règles ; une condition ne porte que sur un champ **placé avant** (jamais un fichier), et sur un champ de groupe seulement depuis le même groupe (évaluée élément par élément). Évaluation en un passage dans l'ordre d'affichage : un champ masqué compte comme vide, le masquage se propage.
- Réponses côté serveur : valeurs des champs/groupes masqués **ignorées et supprimées** ; `itemIndex` contrôlé (0 à `maxItems - 1`, nombre d'éléments déclaré par `groupCounts`) ; champ archivé ou d'une autre démarche refusé ; `submitRequest` revalide tout dans sa transaction (le questionnaire a pu changer depuis le brouillon).
- Étape virtuelle « Informations » pour les champs sans étape ; la migration crée une vraie étape « Informations » par démarche ayant des champs et passe les champs fichier en phase `documents`. Aucune demande existante modifiée.
- Sauvegarde automatique (`saveDraftStepAction`) : brouillons seulement, formats contrôlés mais champs obligatoires non exigés, sans `request_event` ni revalidation. Crée le brouillon au premier changement d'étape ; l'URL reçoit `?brouillon=<publicId>` (un rechargement redirige vers `/dashboard/demandes/[id]/modifier`). Reprise à `request.lastStepId` (sans clé étrangère : une étape supprimée ramène au début). « Infos requises » rouvre sur le récapitulatif, sans sauvegarde automatique.
- Éditeur : glisser-déposer des étapes (et flèches pour le clavier), champs repliables, clé générée depuis le libellé tant qu'elle n'est pas modifiée, conditions guidées (les conditions imbriquées saisies autrement restent affichées en lecture seule), onglet « Aperçu client » (l'assistant en mode aperçu, rien n'est enregistré). Enregistrement différentiel en une transaction (démarche verrouillée) : étape/groupe/champ retiré **archivé** s'il est référencé par une réponse, sinon supprimé ; journal `DOCUMENT_FIELDS_UPDATED`.
- `phase` (`questionnaire` | `documents`) enregistrée et éditable mais pas encore exploitée par l'assistant : elle servira au lot C (D1).

Tests :
- Unitaires : `form-logic` (14), `request-schema` (14), `questionnaire-rules` (5) — conditions, propagation du masquage, groupes, normalisation, messages d'erreur, contrôles de l'éditeur.
- Intégration (`tests/integration/questionnaire.test.ts`, 13 cas) : valeur masquée ignorée, groupe sous le minimum / au-delà du maximum, `itemIndex` hors limites, champ d'une autre démarche ou archivé, format de téléphone, propriété des fichiers, sauvegarde automatique (brouillon seulement), revalidation à la soumission, enregistrement du questionnaire (création, mise à jour, archivage, erreurs). `tests/integration/actions.test.ts` adapté.
- E2E (`tests/e2e/questionnaire.spec.ts`) : SARL à 2 associés (apport en nature conditionnel, erreur de téléphone, reprise du brouillon, gérant non associé, récapitulatif, paiement simulé, détail). Non lancé en local (navigateurs Playwright absents) ; parcours vérifié à la main sur une base locale (client, paiement simulé, détail client et back-office, éditeur et aperçu).

Reste à faire avant de cocher ✅ :
- [ ] Appliquer les migrations `0004` puis `0005` (`pnpm db:migrate`).
- [ ] Ouvrir la PR et obtenir une CI verte (dont l'E2E).
- [ ] Revoir les questionnaires des démarches réelles dans l'éditeur (étapes, conditions).
- [x] Lot C : exploiter `phase` (questionnaire sans compte, pièces après paiement).

---

## Lot C — Parcours sans compte et conversion

**Dépend de** : B, D1.

- Route publique `/services/[slug]/commencer` : le questionnaire (phase `questionnaire`, **sans fichier**) se remplit sans compte ; état conservé dans le navigateur (`localStorage`, clé par démarche, effacé après création du brouillon).
- À l'étape « Récapitulatif » : création de compte ou connexion **dans le parcours**, puis création du brouillon côté serveur avec revalidation complète (rien n'est cru du navigateur).
- Paiement, puis étape **« Pièces à fournir »** (champs de phase `documents`) ; statut `awaiting_documents` jusqu'à ce que les pièces requises soient déposées, puis `submitted`. Mettre à jour `REQUEST_STATUSES`, `STAFF_STATUS_TRANSITIONS`, la contrainte CHECK, les badges et les e-mails.
- Quiz et simulateur : liens vers `/services/creation-entreprise/commencer?forme=…` avec la forme pré-remplie.
- Relance des brouillons non payés (cron quotidien, J+1 puis J+3, une fois chacune, désinscription en un clic), uniquement pour les comptes créés.

**Tests** : E2E visiteur → questionnaire → inscription → paiement simulé → pièces → soumise ; intégration sur les nouvelles transitions et l'idempotence des relances.

> 🚧 Réalisé sur `dev`, PR à ouvrir.

**Réalisation (10/12/2026)**

Fichiers principaux : `lib/status.ts` (statut `awaiting_documents` « Pièces attendues », transitions) ; `lib/db/schema.ts` + `drizzle/0006_draft_reminders.sql` (CHECK du statut en `NOT VALID`, colonnes de relance, table `email_preference`) et `drizzle/0007_validate_request_status.sql` ; `lib/form-logic.ts` (`effectivePhase`, `restrictToPhase`), `lib/request-schema.ts` (option `phase`), `lib/questionnaire-rules.ts` (règles de phase) ; `lib/request-documents.ts` (`statusAfterQuestionnaire`) ; `lib/fedapay.ts` (paiement → pièces attendues) ; `app/actions/requests.ts` (phases, `saveRequestDocuments`) ; `lib/draft-reminders.ts`, `app/api/cron/daily/route.ts`, `app/api/unsubscribe/route.ts`, `app/desinscription/page.tsx` ; `components/request-wizard/` (props `phase`, `mode="documents"`, `submitOverride`, `onStateChange` ; `guest-request-flow.tsx`) ; pages `services/[slug]/commencer`, `dashboard/demandes/[id]/pieces`, détail et modification de demande ; liens du quiz, du simulateur et de la page démarche.

Écarts et précisions par rapport au plan :
- **Sans compte** : l'état est conservé dans `localStorage` (30 jours, relu et revalidé côté serveur à la création) et effacé dès que la demande existe. Le client **connecté** qui démarre depuis une page démarche garde l'assistant de l'espace client (brouillon sauvegardé côté serveur).
- **Compte dans le parcours** : connexion immédiate ; une inscription exige la confirmation d'e-mail (Better Auth), dont le lien ramène sur `/services/[slug]/commencer` au récapitulatif. Limite : il faut ouvrir le lien **dans le même navigateur** (sinon les réponses sont à ressaisir). Connexion avec 2FA : renvoi vers `/sign-in?next=…`.
- **Phases** : une pièce jointe est toujours en phase `documents` (`effectivePhase`), même mal rangée ; l'éditeur refuse désormais une pièce en phase questionnaire, un bloc sans champ du questionnaire (son nombre d'éléments se choisit avant paiement) et une condition d'un champ du questionnaire portant sur un champ de la phase pièces. À la création et en brouillon, une pièce envoyée est **ignorée** (le contrôle de propriété a lieu au dépôt). « Infos requises » rouvre tout le questionnaire, pièces comprises.
- **Pièces attendues** : seulement si des pièces **obligatoires** (visibles selon les réponses) manquent ; sinon la demande part directement en `submitted`. Statut calculé dans la transaction du paiement (ou de la soumission d'une démarche gratuite). Dépôt : phase `documents` seule, nombre d'éléments des blocs figé, « Enregistrer sans transmettre » possible. Le personnel peut passer `awaiting_documents` → `in_review` (pièces reçues par un autre canal), `need_info` ou `rejected`. E-mail de paiement : lien direct vers le dépôt des pièces.
- **Relances** : clients vérifiés seulement, brouillons non payés de moins de 14 jours (pas de relance massive des anciens brouillons au déploiement), J+1 de la dernière activité puis 2 jours après la première, réservation par mise à jour conditionnelle. Désinscription : lien vers `/desinscription` (bouton, sans JavaScript) et en-têtes `List-Unsubscribe` / `List-Unsubscribe-Post` (POST `/api/unsubscribe`, un GET ne désinscrit pas).
- Seed : la pièce d'identité des associés devient obligatoire (déposée après paiement).

Tests :
- Unitaires : validation par phase (`request-schema`, 5 cas), règles de phase de l'éditeur (`questionnaire-rules`).
- Intégration (`tests/integration/documents-flow.test.ts`, 12 cas) : gratuite / payante → `awaiting_documents` ou `submitted`, idempotence du webhook rejoué, dépôt partiel puis complet, refus (champ du questionnaire, élément hors bloc, pièce d'autrui, demande d'autrui, statut), conservation des pièces d'un ancien brouillon, transitions du personnel, relances J+1/J+3 et double exécution, comptes exclus, désinscription (POST, GET sans effet, jeton inconnu). `actions.test.ts` et `questionnaire.test.ts` adaptés.
- E2E (`tests/e2e/guest-flow.spec.ts`) : visiteur → questionnaire (forme préremplie, reprise après rechargement) → connexion dans le parcours → paiement simulé → « Pièces attendues » → étape pièces ; inscription dans le parcours (confirmation demandée, réponses conservées). Le téléversement réel n'est pas joué en E2E (Vercel Blob). Non lancé en local (navigateurs Playwright absents) ; parcours vérifié à la main sur une base locale.

Reste à faire avant de cocher ✅ :
- [ ] Appliquer les migrations `0006` puis `0007` (`pnpm db:migrate`).
- [ ] Ouvrir la PR et obtenir une CI verte (dont l'E2E).
- [ ] Repasser les questionnaires des démarches réelles dans l'éditeur (pièces en phase « Pièces », blocs avec au moins un champ du questionnaire).

---

## Lot D — Formules, options et frais légaux

**Dépend de** : D3, D4.

**Données**
- `document_offer` : `documentTypeId`, `key`, `name` (Essentiel / Standard / Express), `description`, `price` (honoraires XOF), `features` (jsonb), `delayLabel`, `highlight`, `sortOrder`, `active`.
- `document_option` : options payantes (traitement express, domiciliation, annonce légale…), `price`, `offerKeys` compatibles.
- `document_fee` : frais légaux par formule (`label`, `amount`, `payee` : APIEx, greffe, notaire…).
- `request` : `offerId`, `selectedOptions` (jsonb), et **montants figés** `feesAmount`, `servicesAmount`, `totalAmount` au moment du choix.

**Tâches**
- Migration : chaque démarche existante reçoit une formule « Standard » au prix actuel ; `document_type.price` reste en lecture le temps de la transition puis est retiré.
- `startRequestPayment` : montant = `totalAmount` figé ; la règle actuelle « prix modifié → annulation du paiement en attente » s'applique au total.
- Choix de la formule en première étape du questionnaire ; récapitulatif détaillé honoraires / frais légaux / options.
- Back-office des formules, options et frais dans `/admin/demarches`.
- Les lignes de facture (A2) reprennent ce détail.

**Tests** : intégration (montant falsifié refusé, option incompatible refusée, total recalculé côté serveur, webhook vérifie le total figé).

> 🚧 Réalisé sur `dev`, PR à ouvrir.

**Réalisation (10/12/2026)**

Fichiers principaux : `lib/db/schema.ts` + `drizzle/0008_offers_and_fees.sql` (tables, colonnes de la demande, FK et CHECK en `NOT VALID`, reprise des données) et `drizzle/0009_validate_request_offer.sql` ; `lib/pricing.ts` (pur, partagé client/serveur), `lib/offer-rules.ts` (pur, règles du back-office), `lib/offers.ts` (`loadPricingCatalog`, `applyRequestPricing`, server-only) ; `app/actions/offers.ts` (`adminSaveOffers`), `app/actions/requests.ts`, `app/actions/admin.ts` ; `lib/fedapay.ts` (`startRequestPayment`, `processPaymentSuccess`, `PaymentAmountMismatchError`), `app/api/webhooks/fedapay/route.ts` ; `lib/invoices.ts`, `lib/invoice-format.ts` (`splitTaxExcluding`) ; `components/offers-editor.tsx`, `components/request-wizard/offer-picker.tsx`, `components/pricing-breakdown.tsx`, `components/request-wizard/request-wizard.tsx` et `guest-request-flow.tsx` ; pages `admin/demarches/[id]/formules` (nouvelle), `services/[slug]` (+ `commencer`), `dashboard/nouvelle-demande`, `dashboard/demandes/[id]` (+ `modifier`), `admin/demandes/[id]` ; `lib/db/seed.ts` (formules de démonstration).

Écarts et précisions par rapport au plan :
- Tables `document_offer` (avec `archived` en plus de `active`), `document_fee` (rattachée à la formule, avec `sortOrder`), `document_option` (`offerKeys` vide = toutes les formules). Les clés (`essentiel`, `express`…) servent d'identifiants dans les actions : jamais de montant envoyé par le client.
- Sur `request` : `offerId` (`ON DELETE SET NULL`), `pricing` (jsonb : copie figée de la formule, des options et des frais légaux, au lieu d'un `selectedOptions` seul), `servicesAmount`, `optionsAmount` (en plus), `feesAmount`, `totalAmount`, avec CHECK `total = honoraires + options + frais`.
- **Montant figé** : recalculé côté serveur depuis le catalogue (`applyRequestPricing`) à chaque enregistrement, sauvegarde automatique et soumission **tant que la demande est un brouillon non payé** ; ensuite il ne bouge plus (« Infos requises » ignore une formule envoyée). Sans formule envoyée : la sélection enregistrée, sinon la formule mise en avant. Un total modifié annule le paiement en attente (règle existante, appliquée au total).
- **Webhook** : un paiement approuvé dont le montant diffère du total figé n'est pas validé (`PaymentAmountMismatchError`) ; le webhook répond 400 et alerte (`fedapay-total-demande-incoherent`), aucun numéro de reçu consommé. Cas visé : lien de paiement d'une ancienne sélection payé après un changement d'option (régularisation manuelle).
- `document_type.price` est conservé comme **prix d'appel** (« à partir de », formule active la moins chère, frais compris), recalculé à chaque enregistrement des formules ; plus aucun calcul de paiement ne le lit. Son retrait est laissé à plus tard (cartes et listes l'utilisent).
- Création d'une démarche : le prix saisi devient la formule « Standard » ; la modification d'une démarche ne touche plus au prix (lien vers « Formules et tarifs »).
- Back-office « Formules et tarifs » : formules (ordre, mise en avant unique, points inclus, délai, frais légaux avec bénéficiaire, active/inactive) et options (formules compatibles). Enregistrement en une transaction (démarche verrouillée) : une formule retirée est **archivée** si une demande l'a choisie, supprimée sinon ; frais et options réécrits (les demandes en gardent la copie) ; journal `DOCUMENT_OFFERS_UPDATED`. Au moins une formule active exigée.
- Client : écran « Formule » en première étape de l'assistant quand il y a un choix (plusieurs formules ou des options), sinon sauté ; options incompatibles retirées au changement de formule ; détail honoraires / options / frais légaux au récapitulatif, sur le détail de la demande (client et back-office) et sur la page publique de la démarche (comparatif des formules). Parcours sans compte : la sélection est conservée dans `localStorage` avec les réponses.
- **Reçu** (A2) : une ligne par élément (honoraires de la formule, chaque option, chaque frais légal avec son bénéficiaire) si le détail correspond au montant payé, sinon une ligne comme avant. La TVA n'est extraite que des honoraires et options, pas des frais légaux (débours reversés).
- Migration des données : une formule « Standard » par démarche au prix actuel ; chaque demande existante y est rattachée, montant figé = dernier paiement approuvé s'il existe, sinon le prix actuel (vérifié sur une base contenant des demandes payées, non payées et gratuites).
- Seed : trois formules de démonstration (Essentiel, Standard, Express, frais APIEx de 17 000 F) et deux options pour la création d'entreprise. **Montants indicatifs**, à faire valider (honoraires) et vérifier auprès de l'APIEx (frais) avant production.

Tests :
- Unitaires (`tests/unit/pricing.test.ts`, 12 cas) : calcul, refus (formule inconnue, option inconnue, incompatible, en double), sélection par défaut, options incompatibles retirées, prix d'appel, règles du back-office, TVA hors frais légaux.
- Intégration (`tests/integration/offers.test.ts`, 14 cas) : montant falsifié ignoré, formule inconnue et option incompatible refusées, formule par défaut, recalcul (option ajoutée, tarif modifié) et annulation de l'ancien paiement, montant figé après paiement, démarche gratuite, démarche sans formule active, webhook refusant un montant différent du total figé (alerte, aucun reçu), reçu détaillé avec TVA hors frais, back-office (droits, enregistrement, archivage, incohérences, formule Standard à la création). Helpers de test alignés sur la migration (formule « Standard », montant figé).
- E2E : `questionnaire.spec.ts` (choix Express + option, option incompatible masquée, détail au récapitulatif, montant du bouton et du reçu) et `guest-flow.spec.ts` (écran « Formule », sélection conservée au rechargement) adaptés. Non lancés en local (navigateurs Playwright absents) ; vérifié à la main sur une base locale (éditeur des formules, choix de formule et sauvegarde automatique, détail de la demande, page publique).

Reste à faire avant de cocher ✅ :
- [ ] Appliquer les migrations `0008` puis `0009` (`pnpm db:migrate`).
- [ ] Ouvrir la PR et obtenir une CI verte (dont l'E2E).
- [ ] Saisir les vraies formules, frais légaux (montants APIEx / greffe / notaire) et options de chaque démarche dans « Formules et tarifs ».
- [ ] V2 (D3) : frais légaux calculés selon le capital (logique du simulateur).
- [ ] Retirer `document_type.price` quand plus aucun affichage ne l'utilise (remplacer par `startingPrice`).

---

## Lot E — Génération des actes et signature

### E1. Actes pré-remplis depuis le questionnaire

**Dépend de** : A1, B.

- Relier `legal_template` à une démarche : table `document_type_template` (`documentTypeId`, `templateId`, correspondance champ → marqueur).
- Étendre `fillTemplate` aux **sections répétées** (`{{#associes}} … {{/associes}}`) et aux conditions simples, en déplaçant le moteur dans un module partagé utilisable côté serveur.
- Bouton agent « Générer les actes » : produit les DOCX/PDF en **brouillon** que l'agent relit, modifie si besoin, puis publie comme livrable (A1). Jamais de livraison automatique sans relecture.
- Modèles initiaux à faire valider par un juriste : statuts SARL et SUARL, déclaration de souscription et de versement, PV de nomination du gérant.

> 🚧 Réalisé sur `dev`, PR à ouvrir.

**Réalisation (10/12/2026)**

Fichiers principaux : `lib/act-template.ts` (moteur pur, partagé client/serveur) ; `lib/template-documents.ts` (`fillTemplate` passe par le moteur) ; `lib/db/schema.ts` + `drizzle/0010_act_templates.sql` (tables `document_type_template` et `request_act`, nouvelles tables seulement) ; `lib/acts.ts` (`loadActLinks`, `prepareActRendering`, `buildActFile`, server-only) ; `lib/deliverables.ts` (`insertDeliverable`, extrait de `addDeliverableAction` pour être partagé) ; `app/actions/acts.ts` ; `app/api/acts/[id]/route.ts` ; `app/api/cron/data-retention/route.ts` ; `components/act-templates-editor.tsx`, `components/request-acts-admin.tsx` ; pages `admin/demarches/[id]/actes` (nouvelle) et `admin/demandes/[id]` ; `lib/db/seed.ts`.

Écarts et précisions par rapport au plan :
- **Syntaxe** : `{{cle}}`, filtres `{{cle|lettres}}` (nombre en toutes lettres) et `{{cle|majuscules}}`, bloc répété `{{#bloc}} … {{/bloc}}` (dans le bloc, `{{cle}}` vise d'abord le champ de l'élément, puis le contexte englobant), conditions `{{#cle}}` (renseigné), `{{^cle}}` (vide), `{{#cle=Valeur}}` / `{{^cle=Valeur}}` (égalité sans casse ; un choix multiple est comparé à chacune de ses valeurs), marqueurs `{{@date}}` (`{{date}}` conservé), `{{@reference}}`, `{{@client}}`, `{{@demarche}}`, `{{@formule}}`, `{{@numero}}`. Profondeur 3 ; une balise de section seule sur sa ligne ne laisse pas de ligne vide. Valeurs affichées comme dans le back-office (`displayFieldValue` : montants, dates, téléphones) ; pièces jointes jamais exposées.
- **Valeur vide ou marqueur inconnu** : rendu `[Libellé]` et listé dans `request_act.missing` ; l'agent complète le texte. La publication est refusée tant qu'il en reste, sauf confirmation explicite (`allowIncomplete`, tracé dans l'audit).
- **Correspondance** (`document_type_template.mapping`) : marqueur → clé d'un champ ou d'un bloc ; `bloc.marqueur` pour un champ d'un bloc. Sans correspondance, le marqueur vise le champ de même clé. L'enregistrement refuse un modèle mal formé et une source inconnue ; l'éditeur signale les marqueurs qui resteront à compléter.
- **Modèles** : réutilisation de `legal_template` ; un modèle à usage interne est simplement non publié (absent de la bibliothèque publique). `fillTemplate` (bibliothèque) passe par le même moteur et laisse tels quels les marqueurs inconnus, comme avant.
- **Brouillons** (`request_act`) : générés par le personnel sur une demande soumise (dès « Pièces attendues », jamais sur un brouillon client ni une demande rejetée), jamais visibles du client ni dans son historique ; un seul brouillon par modèle et par demande (index unique partiel). « Générer les actes » ne remplace pas un brouillon existant ; « Régénérer » le remplace après confirmation. Texte modifiable dans la page (rendu brut, jamais HTML) ou téléchargeable en Word/PDF (`/api/acts/[id]`, personnel avec 2FA, journalisé) pour un travail hors plateforme (le document retravaillé se dépose alors par le bloc « Documents à livrer »).
- **Publication** : le fichier (Word par défaut, ou PDF) est construit côté serveur depuis le texte relu (`buildTemplateFile`, mêmes fonctions que la bibliothèque), stocké en privé sous `deliverables/{demande}/` (HTTP hors transaction), puis enregistré comme livrable dans la même transaction que le passage de l'acte à « publié » (événement `deliverable_added`, audit `DELIVERABLE_ADDED` + `ACT_PUBLISHED`, e-mail si la demande est déjà terminée, comme A1). Publication réservée aux statuts de dépôt des livrables (A1). Un acte modifié pendant la construction du fichier n'est pas publié ; le blob d'une publication échouée est supprimé.
- Audit : `DOCUMENT_ACT_TEMPLATES_UPDATED`, `ACTS_GENERATED`, `ACT_UPDATED`, `ACT_DISCARDED`, `ACT_PUBLISHED`, `ACT_DRAFT_ACCESSED`.
- Conservation : les actes des demandes clôturées depuis 5 ans sont supprimés avec les pièces (hors `legalHold`).
- Seed : trois modèles internes rattachés à la création de société (statuts SARL/SUARL avec conditions sur la forme, la nature des apports et la gérance ; déclaration de souscription et de versement ; PV de nomination du gérant). **Rédaction indicative, marquée comme telle dans le texte, à faire valider par un juriste.** Un seul modèle de statuts SARL/SUARL (conditions `{{#forme=SUARL}}`) au lieu de deux.

Tests :
- Unitaires (`tests/unit/act-template.test.ts`, 30 cas) : nombres en lettres, erreurs d'analyse, valeurs et filtres, blocs et rang, conditions (dont choix multiple), valeurs manquantes, lignes vides, compatibilité de `fillTemplate`, contexte et correspondance, contrôle de la correspondance.
- Intégration (`tests/integration/acts.test.ts`, 13 cas) : rattachement (admin seulement, source inconnue, modèle invalide, mise à jour et retrait), génération (contenu rendu, invisible du client, brouillon conservé puis régénéré, refus client / brouillon / rejetée / sans modèle), modification et valeurs à compléter, publication (refus si valeurs à compléter, fichier Word, livrable, événement, audit, e-mail sur demande terminée, refus en « Pièces attendues » et pour un client, acte publié figé), suppression, téléchargement du brouillon (client 404, anonyme 401, agent 200 + audit), purge à 5 ans. Suites d'intégration existantes vertes (refactor de `addDeliverableAction`).
- E2E : non ajouté (parcours du personnel, sans nouveau parcours client ; la publication réelle passe par Vercel Blob). Vérifié à la main sur une base locale : éditeur des modèles (correspondances, marqueurs à compléter), génération des trois actes d'une SARL à deux associés, modification et enregistrement, téléchargement Word et PDF. Publication réelle non jouée en local (pas de jeton Vercel Blob de test).

Reste à faire avant de cocher ✅ :
- [ ] Appliquer la migration `0010` (`pnpm db:migrate`).
- [ ] Faire rédiger / valider les modèles par un juriste, puis les rattacher aux démarches réelles (« Modèles d'actes »).
- [ ] Ouvrir la PR et obtenir une CI verte.
- [ ] Publication réelle d'un acte avec un jeton Vercel Blob de test.

### E2. Signature électronique (après D6)

- Intégration d'un prestataire par son API (appels hors transaction, webhook signé, statut de signature par livrable, document signé ré-archivé).
- Vérifier la valeur probante au regard du Code du numérique (loi n° 2017-20) et de l'Acte uniforme OHADA.

---

## Lot F — Catalogue, pages démarches et référencement

### F1. Catalogue (après D7, contenu validé par un juriste)

Navigation par catégories (table `content_category`) :

| Catégorie | Démarches prioritaires |
|---|---|
| **Créer** | SARL, SUARL, SA, entreprise individuelle (établissement), association, ONG |
| **Modifier** | Transfert de siège, changement de gérant, augmentation de capital, cession de parts, modification de l'objet |
| **Gérer** | Approbation des comptes (AGO), domiciliation, secrétariat juridique |
| **Fermer** | Dissolution, liquidation, radiation |
| **Protéger** | Dépôt de marque (OAPI) |
| **Particuliers** | Casier judiciaire, certificat de nationalité, actes d'état civil |

Chaque démarche : formules, frais, questionnaire, pièces, délais, modèles d'actes liés. Ajout au seed pour la démonstration et les tests.

### F2. Pages démarches

- Colonnes de contenu sur `document_type` : `delayLabel`, `includes` (jsonb), `steps` (jsonb), `faq` (jsonb), `seoTitle`, `seoDescription` ; édition dans le back-office.
- `/services/[slug]` : promesse, comparatif des formules, « Ce qui est inclus », déroulé en étapes, pièces à fournir, FAQ, bouton « Commencer » (lot C), WhatsApp.

### F3. Accueil et confiance

- Repositionner l'accueil sur l'entreprise (créer, gérer, modifier) avec les particuliers en second.
- Témoignages **réels uniquement**, gérés en back-office (table `testimonial` avec consentement de l'auteur) ; indicateurs réels (dossiers traités, délai moyen) calculés en base.
- Page « Qui sommes-nous » : juristes identifiés.

### F4. Référencement

- `app/sitemap.ts` (démarches, articles, modèles publics), `app/robots.ts`.
- `generateMetadata` sur toutes les pages publiques ; images Open Graph.
- JSON-LD : `Service` (démarches), `FAQPage`, `Article`, `Organization`.
- Mesure : Search Console, Core Web Vitals.

> 🚧 Réalisé sur `dev`, PR à ouvrir.

**Réalisation (11/12/2026)**

Fichiers principaux : `lib/db/schema.ts` + `drizzle/0011_catalog_content.sql` (colonnes de contenu sur `document_type`, tables `testimonial` et `team_member`) ; modules purs `lib/catalog.ts` (sections du catalogue), `lib/service-content.ts` (schéma du contenu, titre et description de référencement), `lib/seo.ts` (URL absolues, JSON-LD échappé), `lib/trust-rules.ts` (schémas, seuil d'affichage des indicateurs) ; server-only `lib/trust.ts`, `lib/sitemap.ts` ; `lib/og-image.tsx` ; actions `app/actions/catalog.ts` ; pages `services` (catalogue), `services/[slug]` (+ `opengraph-image`), `a-propos`, accueil, `admin/demarches/[id]/contenu`, `admin/confiance` ; `app/sitemap.ts`, `app/robots.ts`, `app/opengraph-image.tsx` ; `components/service-content-editor.tsx`, `trust-content-editor.tsx`, `json-ld.tsx` ; `lib/db/seed-catalog.ts`.

Écarts et précisions par rapport au plan :
- **F1 Catalogue** : navigation par catégorie sur `/services` (ancres `#creer`, `#modifier`…). Les catégories restent gérées en base ; `CATALOG_SECTIONS` fixe l'ordre du plan et le texte d'introduction (comparaison sans casse ni accents), les autres catégories suivent par ordre alphabétique. Ordre dans une catégorie : `document_type.sortOrder`, puis nom. Seed : 18 démarches de démonstration couvrant toutes les lignes du tableau (SARL/SUARL/EI restent regroupées dans `creation-entreprise`), avec formules, frais légaux, questionnaire sur une étape et pièces en phase `documents`. **Montants, délais, questionnaires et pièces indicatifs, à valider par un juriste (D7) avant publication.** Les deux démarches historiques passent dans « Créer » et « Particuliers » (seed seulement : une base existante garde ses catégories, à renommer dans le back-office).
- **F2 Pages démarches** : colonnes `tagline` (promesse, en plus du plan), `delayLabel`, `includes`, `steps`, `faq`, `seoTitle`, `seoDescription`, `sortOrder` ; édition dans « Page de la démarche » (admin, `adminSaveServiceContent`, audit `DOCUMENT_TYPE_CONTENT_UPDATED`). Sans déroulé saisi, la page affiche le parcours général (questionnaire → compte et paiement → pièces → juriste → documents). Les pièces justificatives (phase `documents`) sont signalées comme demandées après le paiement.
- **F3 Confiance** : `testimonial` exige la date (jamais future) et la preuve du consentement écrit de l'auteur ; non publié par défaut ; suppression définitive (retrait du consentement), audit `TESTIMONIAL_*`. `team_member` (nom, fonction, titres vérifiables, présentation) ; pas de photo (le stockage Blob est privé). Indicateurs calculés en base (`getTrustStatsRaw`) : dossiers terminés, délai moyen sur 12 mois entre le premier événement `submitted` (sinon `awaiting_documents`) et le premier `completed` ; **masqués sous 10 dossiers** (`TRUST_STATS_MIN_SAMPLE`). Sections témoignages, chiffres et équipe masquées tant qu'il n'y a rien de réel. Accueil repositionné sur l'entreprise (catégories Créer, Modifier, Gérer, Fermer, Protéger), particuliers en second.
- **F4 Référencement** : `metadataBase` (`NEXT_PUBLIC_APP_URL`) et gabarit de titre « %s — LegalDoc BJ » ; métadonnées et canonique sur toutes les pages publiques (layouts pour les pages client) ; questionnaire `/services/*/commencer`, connexion et inscription non indexés. `sitemap.xml` lu en base à chaque demande (démarches actives, articles publiés non archivés, pages fixes ; les modèles d'actes n'ont pas de page propre). JSON-LD `Organization` (accueil), `Service` + `FAQPage` (démarche), `Article` (ressource), via `components/json-ld.tsx` (échappement de `<`, `>`, `&`, U+2028/2029). Images Open Graph générées (`next/og`). Search Console : `GOOGLE_SITE_VERIFICATION` (facultatif). Core Web Vitals : non instrumenté au-delà de Vercel Analytics (à suivre dans la Search Console).

Tests :
- Unitaires (`tests/unit/catalog-seo.test.ts`, 12 cas) : échappement JSON-LD, `Service` / `FAQPage`, regroupement du catalogue, schéma du contenu, titre et description de référencement, seuil des indicateurs, consentement des témoignages.
- Intégration (`tests/integration/catalog.test.ts`, 11 cas) : contenu d'une démarche (admin seulement, nettoyage, audit, refus), témoignages (admin seulement, consentement, publiés seulement, par démarche, masquage et suppression), équipe, indicateurs (délai moyen, seuil), sitemap (démarches inactives et articles non publiés exclus).
- E2E (`tests/e2e/catalog.spec.ts`) : accueil → catégorie → page démarche → questionnaire ; titre, canonique et JSON-LD ; sitemap et robots ; « Qui sommes-nous ».

Reste à faire avant de cocher ✅ :
- [ ] Appliquer la migration `0011` (`pnpm db:migrate`).
- [ ] Faire valider le catalogue (formules, frais, pièces, questionnaires) par un juriste, puis saisir le contenu des pages.
- [ ] Saisir l'équipe et les premiers témoignages réels (avec consentement écrit).
- [ ] Déclarer le site dans la Search Console (`GOOGLE_SITE_VERIFICATION`) et y soumettre `/sitemap.xml`.
- [ ] Ouvrir la PR et obtenir une CI verte.

---

## Lot G — Droits réels des abonnements — 🚧 réalisé sur `dev`, PR à ouvrir

**Dépend de** : D, D5.

Réalisé : `lib/entitlements.ts` (abonnement actif non échu, meilleure offre si plusieurs sociétés), droits déclarés par offre dans `lib/plans.ts` (`entitlements`, `rank`), quota de consultations par période de 30 jours de l'abonnement (verrou par client), formules `includedFromPlan` (une offre inclut celles des offres inférieures ; plutôt qu'une liste `includedInPlans`) avec honoraires à 0 recalculés à chaque recalcul du brouillon, indicateur « Prioritaire » et tri des files demandes / consultations, droits affichés sur « Mon abonnement ». Promesses retirées : « support 4 h », « juriste dédié », « diagnostic annuel offert », « tarif consultation 15 000 FCFA ». Migrations 0012/0013.

**À confirmer** : sans abonnement, les consultations sont **refusées** (`NO_PLAN_ENTITLEMENTS.consultationsPerPeriod = 0`, message vers `/abonnements`) : il n'existe pas de consultation payante à l'unité. Marquer dans le back-office les formules réellement incluses (aucune ne l'est par défaut).

- `lib/entitlements.ts` : point unique qui répond « ce client a-t-il droit à X ? » à partir de l'abonnement actif.
- Quota de **consultations** juridiques par période (compte des `legal_advice` sur la période en cours) ; au-delà, consultation payante ou blocage avec message.
- **Formalités incluses** : formules marquées `includedInPlans` gratuites (honoraires à 0, frais légaux toujours dus) pour les plans concernés.
- **Priorité** : file du back-office triée par plan, indicateur « Prioritaire ».
- Mettre à jour `lib/plans.ts` pour que chaque promesse affichée corresponde à un droit appliqué (et retirer les autres).

**Tests** : intégration (quota atteint, abonnement expiré, formalité incluse sans paiement des honoraires).

---

## Lot H — Conformité APDP et dette restante — 🚧 réalisé sur `dev`, PR à ouvrir

Réalisé : D9 (`lib/request-access.ts`, permission `requests.view.assigned` : listes, détail, actions, messages, téléchargements, reçus, jeton de dépôt ; un agent ne s'assigne qu'à lui-même), export (`/api/account/export`, ZIP JSON + fichiers, 1 toutes les 10 min, journalisé), suppression du compte (`/dashboard/donnees` → mot de passe → lien e-mail 1 h → `/compte/suppression`, clic obligatoire ; refusée pendant une démarche en cours et pour le personnel ; anonymisation partagée avec le cron), page Confidentialité alignée, 0 avertissement ESLint, `useHydrated()` sur les formulaires restants. Migration 0014.

**Reste** : moniteur externe sur `/api/health` (configuration), Prettier dans un commit dédié (non lancé : à faire quand les PR A–H seront fusionnées, pour ne pas les mettre en conflit), adresse `dpo@legaldoc.bj` et nom exact de l'hébergeur de la base à confirmer sur la page Confidentialité.

- **Export des données** du compte (JSON + pièces, archive téléchargeable, journalisé).
- **Suppression du compte** à la demande : anonymisation identique au cron, sauf `legalHold` et pièces comptables conservées 10 ans ; confirmation par mot de passe et e-mail.
- Page **Confidentialité** alignée sur le code : durées 5 / 3 / 10 ans, sous-traitants (Vercel, Resend, FedaPay, hébergeur de la base, prestataire de signature), transferts hors du Bénin.
- Accès des agents limité aux demandes assignées + file « non assignées » (D9, `requests.view.assigned`) ; les admins voient tout.
- Restes de l'audit : 16 avertissements ESLint, `useHydrated()` sur tous les formulaires, moniteur externe sur `/api/health`, Prettier dans un commit dédié.

---

## 12. Définition de « terminé » (commune à tous les lots)

Chaque sous-lot n'est fusionné que si :

- [ ] Schéma modifié dans `lib/db/schema.ts`, migration générée **relue**, SQL **et** snapshot commités ; nouvelles FK/CHECK en `NOT VALID` puis validées.
- [ ] Toute nouvelle table exposée a un `publicId` ; aucun id interne dans les URL ni les e-mails.
- [ ] Chaque server action : `runAction()`, `requireUser`/`requireStaff`/`requireAdmin`, validation Zod, propriété vérifiée côté serveur, `createAuditLog` si sensible.
- [ ] Écritures multi-tables en `db.transaction` ; aucun appel HTTP externe dans une transaction.
- [ ] Tests unitaires et d'intégration ; test obligatoire pour tout ce qui touche paiement, webhook, cron ou droits d'accès ; E2E pour chaque nouveau parcours client.
- [ ] Interface en français, jetons de couleur sémantiques, composants `components/ui`, prop `render` (jamais `asChild`).
- [ ] `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build` verts ; CI verte.
- [ ] `docs/AUDIT.md` et `CLAUDE.md` mis à jour (nouvelles tables, statuts, règles).
- [ ] Vérifié dans le navigateur sur une base locale.

---

## 13. Suivi

| Sous-lot | Statut | PR | Date |
|---|---|---|---|
| D1–D9 décisions | ✅ tranchées (D2, D7, D8 : infos à fournir) | — | 2026-12-09 |
| A1 Livrables | 🚧 réalisé sur `dev` (`542d66f`) : migration à appliquer, PR et E2E du dépôt réel à faire | — | 2026-12-09 |
| A2 Factures | 🚧 réalisé sur `dev` : migration à appliquer, `COMPANY_*` à renseigner, PR et E2E à faire ; e-MECeF en attente de D2 | — | 2026-12-09 |
| A3 Messagerie, WhatsApp | 🚧 réalisé sur `dev` : migration à appliquer, numéro WhatsApp à fournir (D8), PR et E2E à faire | — | 2026-12-09 |
| B Moteur de questionnaire | 🚧 réalisé sur `dev` : migrations 0004/0005 à appliquer, PR et E2E à faire ; `phase` exploitée au lot C | — | 2026-12-10 |
| C Parcours sans compte | 🚧 réalisé sur `dev` : migrations 0006/0007 à appliquer, PR et E2E à faire | — | 2026-12-10 |
| D Formules et frais | 🚧 réalisé sur `dev` : migrations 0008/0009 à appliquer, vraies formules à saisir, PR et E2E à faire | — | 2026-12-10 |
| E1 Génération d'actes | 🚧 réalisé sur `dev` : migration 0010 à appliquer, modèles à faire valider par un juriste, PR à faire | — | 2026-12-10 |
| E2 Signature électronique | ⏳ | — | — |
| F Catalogue et SEO | 🚧 réalisé sur `dev` : migration 0011 à appliquer, catalogue à faire valider par un juriste, équipe et témoignages à saisir, PR à faire | — | 2026-12-11 |
| G Droits des abonnements | 🚧 réalisé sur `dev` : migrations 0012/0013 à appliquer, formules incluses à marquer, refus des consultations sans abonnement à confirmer, PR et E2E à faire | — | 2026-12-11 |
| H Conformité et dette | 🚧 réalisé sur `dev` : migration 0014 à appliquer, moniteur `/api/health` et Prettier restants, PR et E2E à faire | — | 2026-12-11 |
