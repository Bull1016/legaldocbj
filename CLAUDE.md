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
pnpm audit --prod            # vulnérabilités des dépendances
pnpm db:generate             # génère une migration SQL depuis lib/db/schema.ts
pnpm drizzle-kit migrate     # applique les migrations (préférer à db:push)
pnpm db:seed                 # données de démonstration (lit .env)
pnpm admin:create [email] [motDePasse] [nom]   # premier admin (sinon ADMIN_MAIL/ADMIN_PASS)
```

- `pnpm lint` ne fonctionne pas : ESLint n'est pas encore installé.
- Il n'y a pas encore de tests.

## Architecture

```
app/
  actions/        Server actions ("use server") : admin, requests, subscription, legal-advice
  api/            auth/[...all] (Better Auth), documents/[id] (téléchargement authentifié, attachment + CSP sandbox),
                  uploads (jeton de téléversement client Vercel Blob), webhooks/fedapay (signé),
                  cron/data-retention (CRON_SECRET, vercel.json)
  admin/          Back-office (layout : agent ou admin)
  dashboard/      Espace client (layout : client ; le personnel est redirigé vers /admin)
  …               Pages publiques (services/[slug], abonnements, ressources, simulateur, …)
components/       Composants métier ; components/ui = shadcn Base UI
lib/
  auth.ts         Config Better Auth (pool pg brut, pas l'adaptateur Drizzle)
  session.ts      getSessionUser() / requireUser() — relit le rôle en base
  roles.ts        RBAC : admin | agent | client, hasPermission/isStaff/isAdmin
  status.ts       Statuts de demande, types de champs, formatPrice
  fedapay.ts      Création de transaction (HTTP hors transaction SQL) + processPaymentSuccess (idempotent)
  fedapay-webhook.ts  Vérification HMAC de la signature webhook (remplace le SDK fedapay)
  uploads.ts      Liste blanche des types, propriété des blobs, vérification des magic bytes
  audit.ts        createAuditLog
  db/             index.ts (pool + drizzle), schema.ts, seed.ts
scripts/          seed.ts, create-admin.ts (lancés via tsx --env-file=.env)
drizzle/          Migrations SQL + snapshots (à commiter)
```

Flux de données : lecture directe en base dans les Server Components ; mutations via server actions appelées depuis des client components ; `revalidatePath` après écriture.

## Règles à respecter

### Sécurité (non négociable)
- **Chaque server action** commence par `requireUser()` / `requireStaff()` / `requireAdmin()` **et valide ses entrées à l'exécution** (Zod). Les types TypeScript ne protègent rien : une server action est un endpoint POST public.
- Valider les valeurs fermées contre leurs listes : rôles (`ROLES`), statuts (`REQUEST_STATUSES`), types de champs (`FIELD_TYPES`).
- Ne jamais faire confiance à un identifiant ou une URL envoyés par le client (`fieldId`, `fileUrl`, `userId`…) : vérifier l'appartenance côté serveur.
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
- Montants : entiers en **XOF**, sans centimes, affichés avec `formatPrice`.
- Préférer une requête agrégée ou un `JOIN` à des requêtes en boucle ; paralléliser les requêtes indépendantes avec `Promise.all`.

### Next.js / React
- Server Components par défaut ; `"use client"` seulement pour l'interactivité.
- `params`, `searchParams`, `headers()`, `cookies()` sont asynchrones (`await`).
- Dans une page, utiliser `getSessionUser()` + `redirect()` : `requireUser()` lève une exception (réservé aux actions).
- `useSearchParams` doit être entouré d'un `<Suspense>`.
- Navigation externe (URL FedaPay) : `window.location.assign`, pas `router.push`.
- Images : `next/image`, fichiers légers (WebP/AVIF).

### UI
- Composants Base UI : utiliser la prop **`render`**, **jamais `asChild`** (Radix). Exemple : `<Button render={<Link href="/x" />}>Texte</Button>`, ou `<Link className={buttonVariants()}>`.
- Couleurs : uniquement les jetons sémantiques de `app/globals.css` (`bg-card`, `text-muted-foreground`, `text-success`, `bg-warning/15`…). Pas de `slate-*` / `emerald-*` codés en dur (ça casse le mode sombre).
- Utiliser les composants de `components/ui` (ex. `Select`) plutôt que des éléments natifs restylés.
- Interface entièrement **en français** ; icônes `lucide-react` avec `aria-hidden="true"` quand elles sont décoratives.

## Domaine métier

- Rôles : `client` (ses propres demandes), `agent` (toutes les demandes, traitement, accès back-office), `admin` (tout, y compris rôles et démarches).
- Statuts d'une demande : `draft → submitted → in_review → need_info ↔ submitted → completed | rejected`.
- Une démarche (`document_type`) a des champs dynamiques (`document_field`) ; les réponses sont dans `request_value`, l'historique dans `request_event`.
- `document_field.options` : format incohérent entre le seed (JSON) et l'UI (virgules), à unifier.
- Paiement : seuls les abonnements créent une transaction FedaPay aujourd'hui ; le paiement des démarches reste à construire.
- Le webhook FedaPay fait foi : il vérifie signature, montant et devise, puis appelle `processPaymentSuccess`.
- Rétention (cron quotidien) : pièces des demandes clôturées supprimées après 5 ans, comptes inactifs anonymisés après 3 ans, paiements supprimés après 10 ans, sauf `legalHold`.

## Variables d'environnement

Voir `.env.exemple`. Indispensables : `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL` (sert au callback FedaPay), `BLOB_READ_WRITE_TOKEN`, `FEDAPAY_ENVIRONMENT` (`sandbox` | `live`), `FEDAPAY_WEBHOOK_SECRET`, `CRON_SECRET`. Facultatives : `FEDAPAY_SECRET_KEY` (obligatoire en `live`), `RESEND_API_KEY`, `EMAIL_FROM`. Lues seulement par `pnpm admin:create` : `ADMIN_MAIL`, `ADMIN_PASS`, `ADMIN_NAME`. Non lue : `BLOB_STORE_ID`.

## Pièges connus (à corriger, voir `docs/AUDIT.md` §16)

- `/mon-entreprise` plante pour un visiteur non connecté.
- `shadcn` est en devDependencies (CLI) mais `app/globals.css` importe `shadcn/tailwind.css` : ne pas le retirer.
- Dépendance transitive `zod` de `@vercel/blob` forcée en `^4.6.6` via `overrides` dans `pnpm-workspace.yaml`.

## Git

- Travailler sur `dev`, PR vers `main`.
- Messages de commit en anglais, format Conventional Commits (`feat:`, `fix:`, `chore:`, `refactor:`, `docs:`).
- Avant de commiter : `pnpm typecheck` sans erreur, `pnpm build` OK.
