# tests — Vitest et Playwright

Chargé quand on écrit ou lance des tests.

| Dossier | Contenu | Commande |
|---|---|---|
| `unit/` | Sans base | `pnpm test` |
| `integration/` | Vraie base PostgreSQL **locale dédiée** (vidée). Session simulée via `vi.mock("@/lib/session")`, helpers dans `helpers.ts` | `TEST_DATABASE_URL=… pnpm test:integration` |
| `e2e/` | Playwright, lance `pnpm dev` sur `:3200`, base vidée. Comptes dans `users.ts`, base préparée par `prepare-db.ts` | `E2E_DATABASE_URL=… pnpm test:e2e` |
| `stubs/` | Remplacements de modules pour les tests | — |

Lot H : `unit/rules.test.ts` (règles D9), `integration/account.test.ts` (agent limité à ses demandes et à la file : listes, détail, actions, messages, téléchargement ; export ZIP et limite ; suppression : mot de passe, jeton à usage unique et expiré, gel juridique, reçus conservés, refus pendant une démarche et pour le personnel ; anonymisation du cron). `@/lib/auth` et `next/headers` y sont simulés.

Lot G : `unit/entitlements.test.ts` (droits par offre, inclusion hiérarchique, périodes, formule incluse et reçu), `integration/entitlements.test.ts` (quota atteint, période précédente, abonnement échu, formalité incluse sans paiement des honoraires, tri « Prioritaire » du back-office).

Lot F : `unit/catalog-seo.test.ts` (JSON-LD échappé, catalogue, contenu des pages, seuil des indicateurs, consentement), `integration/catalog.test.ts` (droits admin, témoignages publiés seulement, indicateurs calculés, sitemap), `e2e/catalog.spec.ts` (accueil → catégorie → démarche → questionnaire, métadonnées, sitemap, robots). Le seed contient 18 démarches : un E2E qui choisit une démarche le fait par son nom.

Lot E1 : `unit/act-template.test.ts` (moteur des modèles), `integration/acts.test.ts` (rattachement, génération, relecture, publication avec `put` Vercel Blob simulé, téléchargement du brouillon, purge).

Lot D : `unit/pricing.test.ts`, `integration/offers.test.ts` (montant recalculé et figé, options incompatibles, webhook et total figé, reçu détaillé, back-office des formules). `helpers.createDocumentType` crée une formule « Standard » et `helpers.createRequest` fige le montant, comme la migration 0008.

Lot C : `integration/documents-flow.test.ts` (pièces après paiement, transitions, relances, désinscription), `e2e/guest-flow.spec.ts` (visiteur → connexion dans le parcours → paiement simulé → pièces attendues ; le téléversement réel n'est pas joué en E2E).

## Règles

- Les suites d'intégration et E2E **refusent une base non locale** : ne jamais pointer vers une base partagée.
- Toute correction de bug touchant **paiement, webhook, cron ou droits d'accès** s'accompagne d'un test.
- E2E pour chaque nouveau parcours client.
- La CI (`.github/workflows/ci.yml`) lance lint, typecheck, tests unitaires, contrôle des migrations, build, audit, puis intégration et E2E sur un service PostgreSQL.
