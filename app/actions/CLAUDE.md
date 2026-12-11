# app/actions — Server actions

Chargé quand on touche aux server actions (`admin`, `catalog`, `questionnaire`, `offers`, `acts`, `requests`, `deliverables`, `messages`, `subscription`, `legal-advice`, `content`, `company`). Le contexte général est dans [`app/CLAUDE.md`](../CLAUDE.md).

## Règles de sécurité (non négociables)

- Une server action est un **endpoint POST public** : les types TypeScript ne protègent rien.
- Chaque action :
  1. est enveloppée dans `runAction()` (`lib/actions.ts`), qui renvoie `{ ok, data } | { ok: false, error }` ;
  2. commence par `requireUser()` / `requireStaff()` / `requireAdmin()` (`lib/session.ts`, `lib/authz.ts`) ;
  3. **valide ses entrées à l'exécution** avec Zod ;
  4. signale les erreurs attendues avec `throw new ActionError("message en français")`.
- Valider les valeurs fermées contre leurs listes : rôles (`ROLES`), statuts (`REQUEST_STATUSES`), types de champs (`FIELD_TYPES`).
- Réponses d'une demande : toujours repasser par `validateAnswers` (`lib/request-schema.ts`) sur la définition chargée en base (`loadFormDefinition`) ; vérifier `itemIndex` contre les bornes du bloc. `saveDraftStepAction` : brouillons seulement, sans `request_event`. Création et brouillon : phase `questionnaire` uniquement (une pièce envoyée est ignorée). `saveRequestDocuments` : statut `awaiting_documents` seulement, champs de phase `documents` seulement (sinon refus), blocs figés au nombre du questionnaire enregistré.
- Montant d'une demande (lot D) : les actions reçoivent seulement des clés (`offer`, `options`) ; le montant est recalculé par `applyRequestPricing` dans la transaction qui verrouille la demande, et seulement pour un brouillon non payé. Ne jamais lire `document_type.price` pour un paiement. Formules et options : `adminSaveOffers` (admin, `offersPayloadSchema`).
- Actes (lot E1, `acts.ts`) : `adminSaveActTemplates` (admin, correspondance contrôlée par `checkActMapping`) ; génération, modification, suppression et publication réservées au personnel (`requireStaff`). Génération dès `awaiting_documents`, jamais sur un brouillon ni une demande rejetée ; publication seulement dans `DELIVERABLE_STATUSES` (`lib/deliverables.ts`), fichier construit côté serveur et stocké **hors transaction**, puis livrable + acte publié dans une transaction (blob supprimé si elle échoue).
- Catalogue et confiance (lot F, `catalog.ts`) : admin seulement. `adminSaveServiceContent` (`serviceContentSchema`), `adminSaveTestimonial` (`testimonialInputSchema` : consentement daté et prouvé), `adminSaveTeamMember`, suppressions définitives ; tout est journalisé et revalide accueil, catalogue, page démarche et sitemap.
- Droits des abonnements (lot G) : ne jamais relire `subscription` dans une action, passer par `lib/entitlements.ts`. `createLegalAdviceAction` contrôle le quota de consultations sous verrou consultatif (`code: "quota_reached"`). Formalité incluse : seulement via `applyRequestPricing` (jamais d'honoraires à 0 venant du client). `adminSaveOffers` accepte `includedFromPlan` (offre de `PLAN_IDS` ou null).
- Accès aux demandes (D9, lot H) : toute action du personnel sur une demande vérifie `canStaffAccessRequest(me, req)` après l'avoir chargée (« Demande introuvable » sinon) ; assignation : `canStaffAssign`.
- Compte (lot H, `account.ts`) : `requestAccountDeletionAction` (mot de passe via `auth.api.verifyPassword`, un e-mail toutes les 2 min au plus) et `confirmAccountDeletionAction` (jeton seul, sans session : `eraseAccountWithToken`).
- Les changements de statut passent par `canStaffTransition()` (`lib/status.ts`) : ne jamais écrire un statut sans vérifier la transition.
- Ne jamais faire confiance à un identifiant ou une URL envoyés par le client (`fieldId`, `fileUrl`, `userId`…) : vérifier l'appartenance côté serveur.
- Les arguments des actions utilisent le `publicId` (validé par `publicIdSchema` de `lib/public-id.ts`), jamais l'id interne, sauf `fieldId` et `categoryId` imbriqués dans les formulaires.
- **Ne rien exporter d'un fichier `"use server"` qui ne soit pas une action** : chaque export devient appelable. Les helpers vont dans `lib/` avec `import "server-only"`.
- Pas de fichier téléversé dans une server action : le client téléverse via `/api/uploads` ; l'action revérifie propriété et magic bytes (`lib/uploads.ts`) avant d'enregistrer.
- Journaliser avec `createAuditLog` (`lib/audit.ts`) toute action sensible : rôles, statuts, assignations, démarches, paiements, accès aux documents.

## Écritures

- Écriture dans plusieurs tables → `db.transaction`. Aucun appel HTTP externe (FedaPay, Resend) dans la transaction : e-mails envoyés **après** commit.
- `updatedAt: new Date()` à la main à chaque mise à jour.
- Contenus catégorisés : écrire `categoryId` (vérifié par `resolveCategory`, `lib/category-store.ts`) **et** la copie du nom dans la colonne texte `category`. Création de catégorie réservée aux admins (`createCategoryAction`).
- `revalidatePath` après écriture.

## Tests

Toute correction touchant paiement ou droits d'accès s'accompagne d'un test d'intégration (voir [`tests/CLAUDE.md`](../../tests/CLAUDE.md)).
