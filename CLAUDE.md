# CLAUDE.md

**LegalDoc BJ** : plateforme de démarches juridiques et administratives au Bénin (catalogue de démarches avec formulaires dynamiques, espace client, back-office agents/admins, paiement FedaPay, abonnements).

Ce fichier est l'**index** : il ne contient que ce qui sert partout. Les règles de chaque zone sont dans le `CLAUDE.md` de son dossier, chargé automatiquement dès qu'on lit un fichier de ce dossier. Si une tâche concerne une zone sans encore en avoir ouvert de fichier, **lire d'abord son `CLAUDE.md`**.

## Où trouver quoi

| Je travaille sur… | Lire |
|---|---|
| Pages, layouts, routage, règles Next.js/React | [`app/CLAUDE.md`](app/CLAUDE.md) |
| Server actions (sécurité, Zod, audit, transitions de statut) | [`app/actions/CLAUDE.md`](app/actions/CLAUDE.md) |
| Routes API, webhook FedaPay, crons, téléchargements | [`app/api/CLAUDE.md`](app/api/CLAUDE.md) |
| Composants, UI Base UI, couleurs, formulaires | [`components/CLAUDE.md`](components/CLAUDE.md) |
| Modules serveur, **domaine métier**, variables d'environnement | [`lib/CLAUDE.md`](lib/CLAUDE.md) |
| Schéma, requêtes, transactions, seed | [`lib/db/CLAUDE.md`](lib/db/CLAUDE.md) |
| Migrations SQL | [`drizzle/CLAUDE.md`](drizzle/CLAUDE.md) |
| Tests unitaires, intégration, E2E, CI | [`tests/CLAUDE.md`](tests/CLAUDE.md) |
| Problèmes connus et dette | [`docs/AUDIT.md`](docs/AUDIT.md) (avant toute tâche non triviale ; mettre à jour la section corrigée) |
| Feuille de route, décisions D1–D9 | [`docs/PLAN_EXECUTION_LEGALSTART.md`](docs/PLAN_EXECUTION_LEGALSTART.md) |
| Particularités de cette version de Next.js | [`AGENTS.md`](AGENTS.md) et `node_modules/next/dist/docs/` |

Une tâche qui traverse plusieurs zones (ex. nouvelle démarche : schéma + action + formulaire + test) → lire chaque `CLAUDE.md` concerné avant de coder.

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript strict · Drizzle ORM + `pg` (PostgreSQL) · Better Auth (e-mail/mot de passe + `twoFactor`) · Vercel Blob (privé) · FedaPay · Resend (via `fetch`) · Tailwind CSS v4 · shadcn/ui variante **Base UI** · pnpm.

## Commandes

```bash
pnpm install
pnpm dev          # http://localhost:3000
pnpm typecheck    # avant chaque commit
pnpm lint
pnpm build        # vérifie aussi les types
pnpm test         # unitaires ; intégration et E2E : voir tests/CLAUDE.md
pnpm audit --prod
```

Base de données (`db:generate`, `db:migrate`, `db:seed`, `admin:create`) : voir [`lib/db/CLAUDE.md`](lib/db/CLAUDE.md).

## Règles transverses (toujours valables)

- Interface entièrement **en français**.
- Identifiants publics : URL, liens d'e-mails et arguments d'actions utilisent le `publicId` (UUID) ; l'id interne ne sort pas du serveur.
- Toute mutation passe par une server action protégée (`runAction` + `require*` + Zod) : détails dans `app/actions/CLAUDE.md`.
- Toute correction touchant **paiement, webhook, cron ou droits d'accès** s'accompagne d'un test.
- Logs serveur via `logger.*`, jamais `console.*`.
- Ne jamais commiter `.env` (modèle : `.env.exemple`).
- Prettier est configuré mais pas appliqué : ne pas lancer `pnpm format` dans un commit fonctionnel.

## Git

- Travailler sur `dev`, PR vers `main`.
- Messages de commit en anglais, Conventional Commits (`feat:`, `fix:`, `chore:`, `refactor:`, `docs:`).
- Avant de commiter : `pnpm lint` et `pnpm typecheck` sans erreur, `pnpm build` OK.

## Maintenance de ces fichiers

Une règle nouvelle va dans le `CLAUDE.md` de la zone qu'elle concerne, pas ici. N'ajouter ici que ce qui vaut pour tout le projet, et garder la table « Où trouver quoi » à jour quand un `CLAUDE.md` est créé ou supprimé.
