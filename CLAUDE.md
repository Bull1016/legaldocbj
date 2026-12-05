# CLAUDE.md

Guide pour travailler sur **LegalDoc BJ** : plateforme de démarches juridiques et administratives au Bénin (catalogue de démarches avec formulaires dynamiques, espace client, back-office agents/admins, paiement FedaPay, abonnements).

> L'audit complet, avec la liste des problèmes connus et le plan d'action priorisé, est dans [`docs/AUDIT.md`](docs/AUDIT.md). Lis-le avant toute tâche non triviale, et mets à jour la section concernée quand un point est corrigé.

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript strict · Drizzle ORM + `pg` (PostgreSQL) · Better Auth (e-mail/mot de passe + plugin `twoFactor`) · Vercel Blob (privé) · FedaPay · Resend (via `fetch`) · Tailwind CSS v4 · shadcn/ui variante **Base UI** (`style: base-nova`) · pnpm.

## Commandes

```bash
pnpm install
pnpm dev                     # http://localhost:3000
pnpm build                   # vérifie aussi les types
pnpm typecheck               # tsc --noEmit : à lancer avant chaque commit
pnpm lint                    # ESLint (eslint-config-next)
pnpm audit --prod            # vulnérabilités des dépendances
pnpm db:generate             # génère une migration SQL depuis lib/db/schema.ts
pnpm db:migrate              # applique les migrations (jamais db:push sur une base partagée)
pnpm db:seed                 # données de démonstration (lit .env)
pnpm admin:create [email] [motDePasse] [nom]   # premier admin (sinon ADMIN_MAIL/ADMIN_PASS)
pnpm test                    # tests unitaires (Vitest)
TEST_DATABASE_URL=… pnpm test:integration   # vraie base PostgreSQL LOCALE dédiée (vidée)
E2E_DATABASE_URL=… pnpm test:e2e            # Playwright (lance pnpm dev sur :3200, base vidée)
```

- Tests : `tests/unit` (sans base), `tests/integration` (session simulée via `vi.mock("@/lib/session")`, helpers dans `helpers.ts`), `tests/e2e` (comptes dans `users.ts`, base préparée par `prepare-db.ts`). Les suites d'intégration et E2E refusent une base non locale.
- La CI (`.github/workflows/ci.yml`) lance lint, typecheck, tests unitaires, contrôle des migrations, build, audit, puis intégration et E2E sur un service PostgreSQL.
- Toute correction de bug touchant paiement, webhook, cron ou droits d'accès s'accompagne d'un test.
- Prettier est configuré mais pas encore appliqué au code : ne pas lancer `pnpm format` dans un commit fonctionnel.
- E-mails en local : sans `RESEND_API_KEY`, ils sont écrits dans la console du serveur avec leurs liens complets.

## Architecture

```
app/
  actions/        Server actions ("use server") uniquement : admin, requests, subscription, legal-advice, content, company
  api/            auth/[...all] (Better Auth), documents/[id] (téléchargement authentifié, attachment + CSP sandbox),
                  uploads (jeton de téléversement client Vercel Blob), webhooks/fedapay (signé),
                  cron/data-retention et cron/daily (CRON_SECRET, vercel.json)
  admin/          Back-office (layout : agent ou admin avec 2FA) : demandes, conseils, utilisateurs,
                  démarches, modeles, articles, journal (journal d'audit)
  compte/securite Activation 2FA (obligatoire pour le personnel)
  dashboard/      Espace client (layout : client ; le personnel est redirigé vers /admin) : demandes
                  (+ modifier), conseils, entreprise, abonnement, paiement/[reference] (retour FedaPay)
  …               Pages publiques (services/[slug], abonnements, ressources, simulateur, …)
components/       Composants métier ; components/ui = shadcn Base UI
lib/
  auth.ts         Config Better Auth (pool pg brut, pas l'adaptateur Drizzle)
  session.ts      getSessionUser() (React.cache) / requireUser() — relit rôle et 2FA en base
  authz.ts        requireStaff/requireAdmin (actions) ; getStaffPageUser/getAdminPageUser (pages, redirigent)
  actions.ts      runAction() + ActionError : format { ok, data } | { ok: false, error }
  admin-queries.ts / queries.ts   Lectures (server-only) du back-office / de l'espace client
  roles.ts        RBAC : admin | agent | client, hasPermission/isStaff/isAdmin
  status.ts       Statuts, transitions autorisées (STAFF_STATUS_TRANSITIONS), types de champs, formatPrice
  fedapay.ts      createFedaPayTransaction (demande ou abonnement, HTTP hors transaction SQL),
                  startRequestPayment, syncPaymentWithFedaPay, processPaymentSuccess (idempotent)
  plans.ts        Offres d'abonnement (source unique des prix), durée 30 jours
  notifications.ts  E-mails transactionnels (échappés, envoyés après commit)
  fedapay-webhook.ts  Vérification HMAC de la signature webhook (remplace le SDK fedapay)
  uploads.ts      Liste blanche des types, propriété des blobs, vérification des magic bytes
  audit.ts        createAuditLog
  logger.ts       Logs JSON structurés (secrets masqués) : utiliser logger.* plutôt que console.* côté serveur
  alerts.ts       alertOps() : log + e-mail à ALERT_EMAIL (webhook, cron, incohérences)
instrumentation.ts  onRequestError : journalise toute erreur serveur avec son digest
tests/            unit, integration, e2e (voir Commandes)
  db/             index.ts (pool + drizzle), schema.ts, seed.ts
scripts/          seed.ts, create-admin.ts (lancés via tsx --env-file=.env)
drizzle/          Migrations SQL + snapshots (à commiter)
```

Flux de données : lecture directe en base dans les Server Components ; mutations via server actions appelées depuis des client components ; `revalidatePath` après écriture.

## Règles à respecter

### Sécurité (non négociable)
- **Chaque server action** est enveloppée dans `runAction()`, commence par `requireUser()` / `requireStaff()` / `requireAdmin()` (`lib/authz.ts`) **et valide ses entrées à l'exécution** (Zod). Les types TypeScript ne protègent rien : une server action est un endpoint POST public. Erreurs attendues : `throw new ActionError("message en français")`.
- Les changements de statut passent par `canStaffTransition()` ; ne pas écrire un statut sans vérifier la transition.
- Valider les valeurs fermées contre leurs listes : rôles (`ROLES`), statuts (`REQUEST_STATUSES`), types de champs (`FIELD_TYPES`).
- Ne jamais faire confiance à un identifiant ou une URL envoyés par le client (`fieldId`, `fileUrl`, `userId`…) : vérifier l'appartenance côté serveur.
- Identifiants publics : les URL, les liens des e-mails et les arguments des actions utilisent la colonne `publicId` (UUID, validée par `publicIdSchema` / `parsePublicId` de `lib/public-id.ts`, `notFound()` si invalide) ; l'id interne (`serial`) ne sort pas du serveur, sauf `fieldId` et `categoryId` imbriqués dans les formulaires. Dans les requêtes de liste, `id` contient le `publicId`. Toute nouvelle table exposée reçoit `publicId: uuid("publicId").notNull().defaultRandom().unique()`.
- Ne rien exporter d'un fichier `"use server"` qui ne soit pas une action : chaque export devient appelable. Les helpers serveur vont dans `lib/` avec `import "server-only"`.
- Fichiers téléversés : téléversement client via `/api/uploads` uniquement (pas de fichier dans une server action), liste blanche de `lib/uploads.ts`, propriété et magic bytes revérifiés côté serveur avant enregistrement, servis en `Content-Disposition: attachment`. Pas de `dangerouslySetInnerHTML` sur du contenu non assaini.
- Le paiement simulé (`?simulated=true`) passe toujours par `isSimulatedPaymentAllowed()` (sandbox, sans clé, hors production).
- Journaliser avec `createAuditLog` toute action sensible (rôles, statuts, assignations, démarches, paiements, accès aux documents).
- Ne jamais commiter `.env`. Le modèle est `.env.exemple`.

### Base de données
- Toute opération qui écrit dans plusieurs tables passe par `db.transaction`.
- Pas d'appel HTTP externe (FedaPay, Resend) à l'intérieur d'une transaction SQL.
- Changement de schéma : modifier `lib/db/schema.ts` → `pnpm db:generate` → relire le SQL → `drizzle-kit migrate` → commiter le SQL **et** le snapshot. Ne pas utiliser `db:push` sur une base partagée.
- Les colonnes des tables Better Auth restent en camelCase (imposé par Better Auth).
- Mettre `updatedAt: new Date()` à la main à chaque mise à jour (pas de `$onUpdate`).
- Ne jamais supprimer un `document_field` utilisé par des demandes : l'archiver (`archived = true`). Les formulaires ne lisent que les champs non archivés.
- Nouvelles FK/CHECK sur des tables existantes : `NOT VALID` dans la migration, puis validation séparée.
- Montants : entiers en **XOF**, sans centimes, affichés avec `formatPrice`.
- Préférer une requête agrégée ou un `JOIN` à des requêtes en boucle ; paralléliser les requêtes indépendantes avec `Promise.all`.

### Next.js / React
- Server Components par défaut ; `"use client"` seulement pour l'interactivité.
- `params`, `searchParams`, `headers()`, `cookies()` sont asynchrones (`await`).
- Dans une page, utiliser `getSessionUser()` + `redirect()` : `requireUser()` lève une exception (réservé aux actions).
- `useSearchParams` doit être entouré d'un `<Suspense>`.
- Navigation externe (URL FedaPay) : `window.location.assign`, pas `router.push`.
- Images : `next/image` (optimisation active), fichiers légers (WebP/AVIF).
- Boutons d'envoi des formulaires client : désactivés tant que `useHydrated()` est faux (sinon soumission HTML native et saisie perdue).

### UI
- Composants Base UI : utiliser la prop **`render`**, **jamais `asChild`** (Radix, bloqué par ESLint). Exemple : `<Button nativeButton={false} render={<Link href="/x" />}>Texte</Button>`, ou `<Link className={buttonVariants()}>`.
- Ne jamais passer un composant (fonction, ex. icône lucide) d'un Server Component à un Client Component : passer l'élément rendu (`icon: <Users className="h-4 w-4" />`).
- `Select` : passer `items` (valeur → libellé) pour que `SelectValue` affiche le libellé.
- Couleurs : uniquement les jetons sémantiques de `app/globals.css` (`bg-card`, `text-muted-foreground`, `text-success`, `bg-warning/15`…). Pas de `slate-*` / `emerald-*` codés en dur (ça casse le mode sombre).
- Utiliser les composants de `components/ui` (ex. `Select`) plutôt que des éléments natifs restylés.
- Interface entièrement **en français** ; icônes `lucide-react` avec `aria-hidden="true"` quand elles sont décoratives.

## Domaine métier

- Rôles : `client` (ses propres demandes), `agent` (toutes les demandes, traitement, accès back-office), `admin` (tout, y compris rôles et démarches).
- Statuts d'une demande : `draft → submitted → in_review → need_info ↔ submitted → completed | rejected`.
- Une démarche (`document_type`) a des champs dynamiques (`document_field`) ; les réponses sont dans `request_value`, l'historique dans `request_event`.
- `document_field.options` : `jsonb` (`string[]`), utilisé seulement pour le type `select`.
- Catégories (démarches, modèles d'actes, articles) : table `category` avec un `domain` (`CATEGORY_DOMAINS`, `lib/categories.ts`), création réservée aux admins (`createCategoryAction`). Les contenus stockent `categoryId` (vérifié par domaine via `resolveCategory`, `lib/category-store.ts`) **et** une copie du nom dans la colonne texte `category`, lue par les pages publiques : toujours écrire les deux.
- Paiement à la soumission : une démarche payante reste `draft` (paymentStatus `pending`) jusqu'au paiement, puis passe `submitted`. « Infos requises » ne redemande pas de paiement.
- FedaPay : le type d'événement webhook est dans `name` ; la ressource API est sous la clé `"v1/transaction"` (utiliser `extractFedaPayTransaction`) ; `callback_url` = page de retour client, le webhook se configure dans le tableau de bord FedaPay.
- Abonnement : 30 jours par paiement, renouvellement manuel cumulatif, résiliation = `canceledAt` (fin à l'échéance). Un abonnement actif débloque les modèles `isFree = false`.
- Articles en Markdown (rendu `components/markdown.tsx`, saisie WYSIWYG `components/markdown-editor.tsx` qui produit du Markdown), jamais de HTML brut. Suppression d'un article = archivage (`archivedAt`) : toute lecture ou écriture d'article filtre `archivedAt IS NULL`.
- Le webhook FedaPay fait foi : il vérifie signature, montant et devise, puis appelle `processPaymentSuccess` (ou `markPaymentFailed`). La page de retour revérifie aussi le statut auprès de FedaPay.
- Tâche quotidienne `/api/cron/daily` : expiration des abonnements, rappels d'échéance (abonnement J-5, obligations J-7).
- Rétention (cron quotidien) : pièces des demandes clôturées supprimées après 5 ans, comptes inactifs anonymisés après 3 ans, paiements supprimés après 10 ans, sauf `legalHold`.

## Variables d'environnement

Voir `.env.exemple`. Indispensables : `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL` (sert au callback FedaPay), `BLOB_READ_WRITE_TOKEN`, `FEDAPAY_ENVIRONMENT` (`sandbox` | `live`), `FEDAPAY_WEBHOOK_SECRET`, `CRON_SECRET`. `RESEND_API_KEY` et `EMAIL_FROM` sont indispensables en production (vérification d'e-mail, mot de passe oublié). Facultatives : `FEDAPAY_SECRET_KEY` (obligatoire en `live`), `ALERT_EMAIL` (alertes d'exploitation), `STAFF_2FA_OPTIONAL=true` (dev uniquement). Lues seulement par `pnpm admin:create` : `ADMIN_MAIL`, `ADMIN_PASS`, `ADMIN_NAME`. Non lue : `BLOB_STORE_ID`.

## Pièges connus (à corriger, voir `docs/AUDIT.md` §16)

- `shadcn` est en devDependencies (CLI) mais `app/globals.css` importe `shadcn/tailwind.css` : ne pas le retirer.
- Dépendance transitive `zod` de `@vercel/blob` forcée en `^4.6.6` via `overrides` dans `pnpm-workspace.yaml`.

## Git

- Travailler sur `dev`, PR vers `main`.
- Messages de commit en anglais, format Conventional Commits (`feat:`, `fix:`, `chore:`, `refactor:`, `docs:`).
- Avant de commiter : `pnpm lint` et `pnpm typecheck` sans erreur, `pnpm build` OK.
