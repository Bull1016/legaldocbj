# app — Pages et routage (Next.js 16, App Router)

Chargé quand on touche à `app/`. Sous-dossiers ayant leurs propres règles : [`actions/`](actions/CLAUDE.md) (server actions), [`api/`](api/CLAUDE.md) (routes, webhook, crons). Composants : [`components/CLAUDE.md`](../components/CLAUDE.md).

> Cette version de Next.js diffère des données d'entraînement : en cas de doute, lire le guide concerné dans `node_modules/next/dist/docs/` (voir `AGENTS.md`).

## Zones

- `admin/` : back-office (layout : agent ou admin **avec 2FA**) — demandes, messages clients, conseils, utilisateurs, démarches (+ `contenu` : page publique et référencement, `champs` : questionnaire, `formules` : formules, frais légaux et options, `actes` : modèles d'actes et correspondance avec le questionnaire), modèles, articles, `confiance` (témoignages et équipe), journal d'audit.
- `compte/securite` : activation 2FA (obligatoire pour le personnel). `compte/suppression` : confirmation de la suppression du compte par le lien e-mail (sans session, clic obligatoire).
- `dashboard/` : espace client (layout : client ; le personnel est redirigé vers `/admin`) — demandes (+ modifier, `pieces` : dépôt des pièces en « Pièces attendues »), messages, conseils, entreprise, abonnement, `donnees` (export et suppression du compte), `paiement/[reference]` (retour FedaPay).
- Le reste : pages publiques (`services` : catalogue par catégorie, `services/[slug]`, `a-propos`, `services/[slug]/commencer` : questionnaire sans compte, `desinscription`, `abonnements`, `ressources`, `simulateur`, …). Quiz et simulateur renvoient vers `/services/creation-entreprise/commencer?forme=…`.

## Flux de données

- Lecture directe en base dans les Server Components via `lib/queries.ts` (client) et `lib/admin-queries.ts` (back-office).
- Mutations via server actions appelées depuis des client components ; `revalidatePath` après écriture.

## Règles Next.js / React

- Server Components par défaut ; `"use client"` seulement pour l'interactivité.
- `params`, `searchParams`, `headers()`, `cookies()` sont asynchrones (`await`).
- Dans une page : `getSessionUser()` + `redirect()`. `requireUser()` lève une exception (réservé aux actions). Pages du personnel : `getStaffPageUser` / `getAdminPageUser` (`lib/authz.ts`), qui redirigent.
- Identifiants dans les URL : `publicId` validé par `parsePublicId` (`lib/public-id.ts`), `notFound()` si invalide.
- `useSearchParams` doit être entouré d'un `<Suspense>`.
- Navigation externe (URL FedaPay) : `window.location.assign`, pas `router.push`.
- Paiement simulé (`?simulated=true`) : toujours via `isSimulatedPaymentAllowed()`.
- Page de retour de paiement : revérifie le statut auprès de FedaPay (`syncPaymentWithFedaPay`).
- Images : `next/image`, fichiers légers (WebP/AVIF).
- Pas de `dangerouslySetInnerHTML` sur du contenu non assaini ; articles rendus par `components/markdown.tsx`. Seule exception : les données structurées via `components/json-ld.tsx` (`serializeJsonLd`).
- Référencement (lot F4) : toute page publique déclare `metadata` / `generateMetadata` (titre court, le gabarit du layout ajoute « — LegalDoc BJ »), avec un canonique ; une page client (`"use client"`) les déclare dans un `layout.tsx` voisin. Pages privées ou techniques : `robots: { index: false }` et exclues de `app/robots.ts`. Nouvelle page publique indexable → l'ajouter à `STATIC_SITEMAP_PATHS` (`lib/sitemap.ts`). `sitemap.ts` et les images Open Graph lisant la base sont `force-dynamic` (pas de base au build).
- Interface entièrement en français.
