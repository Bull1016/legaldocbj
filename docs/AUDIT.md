# Audit technique — LegalDoc BJ

> **Date** : 1er décembre 2026 · **Branche auditée** : `dev` (commit `ac5e2f2`) · **Public** : développeur·se qui reprend le projet
> **Méthode** : lecture intégrale du code applicatif (≈ 8 000 lignes hors lockfile/snapshots), `tsc --noEmit`, `pnpm build`, `pnpm audit --prod`, `pnpm outdated`, revue croisée avec les skills `next-best-practices` (vercel-labs/openreview) et `vercel-react-best-practices` (vercel-labs/agent-skills) installés depuis skills.sh.
> Les références `fichier:ligne` pointent vers l'état du commit `ac5e2f2`.

---

## Sommaire

1. [Résumé exécutif](#1-résumé-exécutif)
2. [Présentation du projet et de la stack](#2-présentation-du-projet-et-de-la-stack)
3. [Architecture et arborescence](#3-architecture-et-arborescence)
4. [Modèle de données](#4-modèle-de-données)
5. [Flux métier principaux](#5-flux-métier-principaux)
6. [Résultats des vérifications automatiques](#6-résultats-des-vérifications-automatiques)
7. [Constats de sécurité](#7-constats-de-sécurité)
8. [Bugs fonctionnels](#8-bugs-fonctionnels)
9. [Fonctionnalités incomplètes ou factices](#9-fonctionnalités-incomplètes-ou-factices)
10. [Qualité du code et dette technique](#10-qualité-du-code-et-dette-technique)
11. [Performance](#11-performance)
12. [UI, accessibilité et cohérence visuelle](#12-ui-accessibilité-et-cohérence-visuelle)
13. [Base de données et migrations](#13-base-de-données-et-migrations)
14. [Outillage, tests, CI et déploiement](#14-outillage-tests-ci-et-déploiement)
15. [Conformité et données personnelles](#15-conformité-et-données-personnelles)
16. [Plan d'action priorisé](#16-plan-daction-priorisé)
17. [Guide de prise en main](#17-guide-de-prise-en-main)
18. [Annexes](#18-annexes)

---

## 1. Résumé exécutif

LegalDoc BJ est une application Next.js 16 (App Router) de démarches juridiques et administratives pour le Bénin : catalogue de démarches avec formulaires dynamiques, espace client, back-office agents/admins, paiement FedaPay, abonnements entreprise et pages de contenu (modèles d'actes, simulateur, quiz, ressources).

**Points forts**

- Stack moderne et cohérente : Next.js 16, React 19, Drizzle ORM, Better Auth, Tailwind v4, shadcn/ui (Base UI).
- Modèle RBAC simple et centralisé (`lib/roles.ts`), contrôles d'accès faits **côté serveur** dans chaque server action (`requireUser`/`requireStaff`/`requireAdmin`).
- Le rôle est relu en base à chaque requête (`lib/session.ts`), donc un changement de rôle prend effet tout de suite.
- Documents stockés en **Vercel Blob privé** et servis via une route authentifiée qui journalise les accès (`app/api/documents/[id]/route.ts`).
- Webhook FedaPay **signé** et vérifié, contrôle du montant et de la devise, mise à jour idempotente du paiement.
- Effort réel de conformité : tâche de rétention des données (cron), gel juridique (`legalHold`), anonymisation des comptes inactifs, pages CGU / confidentialité / mentions légales.
- Le build de production passe (`pnpm build` OK, 32 routes).

**Points faibles majeurs**

- **Dépendances vulnérables** : Next.js 16.3.0 a 5 vulnérabilités **critiques** (RCE), better-auth 1.6.26 une critique (usurpation de compte). 142 vulnérabilités au total en production (8 critiques, 55 hautes).
- **Les erreurs TypeScript sont masquées** au build (`ignoreBuildErrors: true`) ; `tsc` remonte 15 erreurs, toutes dues à un usage de `asChild` incompatible avec Base UI, ce qui produit du HTML invalide (`<a>` dans `<button>`). *(✅ corrigé en Phase 0.)*
- **XSS stockée possible** via le téléversement de fichiers (aucune liste blanche de types MIME, fichiers servis en ligne sur le domaine de l'application).
- **Téléversement cassé au-delà de 1 Mo** : les fichiers passent par une server action, dont la taille de corps est limitée à 1 Mo par défaut.
- **Le paiement des démarches n'existe pas** : les démarches ont un prix affiché mais aucun parcours de paiement n'est branché ; seul l'abonnement crée une transaction.
- Un paiement FedaPay interrompu au mauvais moment **bloque définitivement** l'utilisateur pour cet abonnement.
- Plusieurs fonctionnalités sont **des maquettes** (assistant, modèles juridiques codés en dur, conseil juridique sans back-office, obligations sans écran, double authentification sans écran d'activation).
- **Aucun test, aucun lint fonctionnel, aucune CI.**
- Le script `db:seed` **ne fait rien** et il n'existe aucun moyen documenté de créer le premier administrateur.

**Appréciation globale**

| Axe | Note /5 | Commentaire |
|---|---|---|
| Architecture | 3,5 | Claire et conventionnelle, mais logique métier dispersée dans les pages |
| Sécurité | 2 | Bonnes bases (RBAC serveur, blobs privés, webhook signé) mais dépendances critiques et XSS |
| Fiabilité / correction | 2 | Pas de transactions, bugs de paiement, upload limité à 1 Mo |
| Complétude fonctionnelle | 2 | Cœur « démarches » fonctionnel ; paiement des démarches et plusieurs modules absents |
| Maintenabilité | 2,5 | Code lisible, mais pas de tests, typage contourné, pas de validation d'entrée |
| Outillage / DevOps | 1 | Pas de lint, pas de tests, pas de CI, migrations et `push` mélangés |

**Verdict** : à ne pas mettre en production en l'état. Le plan de la section 16 donne l'ordre conseillé ; la **phase 0 (1 à 2 jours)** est bloquante.

---

## 2. Présentation du projet et de la stack

| Domaine | Technologie | Version installée | Remarque |
|---|---|---|---|
| Framework | Next.js (App Router, Turbopack) | 16.3.0 | **Mettre à jour vers ≥ 16.4.1** (vulnérabilités critiques) |
| UI | React / React DOM | 19.2.4 | |
| Langage | TypeScript | 5.7.3 | `strict: true`, mais erreurs ignorées au build |
| ORM | Drizzle ORM + drizzle-kit | 0.45.2 / 0.31.10 | Pilote `pg` (node-postgres) |
| Base | PostgreSQL | — | Probablement Neon/Vercel Postgres (pool `pg` classique) |
| Auth | Better Auth (+ plugin `twoFactor`) | 1.6.26 | **Mettre à jour vers ≥ 1.7.7** |
| Stockage fichiers | Vercel Blob (`access: "private"`) | 2.7.0 | |
| Paiement | FedaPay (API REST + SDK `fedapay` pour le webhook) | 1.2.5 | Le SDK embarque un `axios` très vulnérable |
| E-mail | Resend (via `fetch`) | — | Simulation console si `RESEND_API_KEY` absent |
| Style | Tailwind CSS v4, `tw-animate-css`, shadcn (style `base-nova`, Base UI) | 4.3.3 | Jetons de couleur sémantiques dans `app/globals.css` |
| Icônes | lucide-react | 1.17 | |
| Notifications UI | sonner | 2.0.8 | |
| Analytics | @vercel/analytics | 1.6.1 | Activé seulement en production |
| Hébergement visé | Vercel (cron dans `vercel.json`) | — | |
| Gestionnaire de paquets | pnpm 11 (`pnpm-workspace.yaml`) | — | |

Le projet a été amorcé avec **v0.app** (traces : `generator: 'v0.app'` dans `app/layout.tsx`, `V0_RUNTIME_URL` dans `lib/auth.ts`, nom de paquet `my-project`), puis enrichi par plusieurs PR générées par des agents IA (Jules / CodeRabbit d'après l'historique git). C'est utile à savoir : on trouve des incohérences typiques (composants shadcn Radix utilisés avec la variante Base UI, données codées en dur à côté de tables inutilisées, etc.).

---

## 3. Architecture et arborescence

```
legaldocbj/
├── app/                         # App Router
│   ├── layout.tsx               # Layout racine (polices, Toaster, Analytics)
│   ├── page.tsx                 # Accueil + catalogue des démarches (DB)
│   ├── globals.css              # Jetons de thème Tailwind v4 (clair/sombre)
│   ├── actions/                 # Server actions ("use server")
│   │   ├── admin.ts             # Back-office : stats, demandes, rôles, démarches, champs
│   │   ├── requests.ts          # Client : créer / lister / soumettre une demande
│   │   ├── upload.ts            # Téléversement vers Vercel Blob
│   │   ├── subscription.ts      # Souscription d'abonnement + création paiement FedaPay
│   │   └── legal-advice.ts      # Création d'un ticket de conseil juridique
│   ├── api/
│   │   ├── auth/[...all]/       # Handler Better Auth
│   │   ├── documents/[id]/      # Téléchargement authentifié d'une pièce jointe
│   │   ├── webhooks/fedapay/    # Webhook de paiement (signature vérifiée)
│   │   └── cron/data-retention/ # Tâche quotidienne de rétention (Vercel Cron)
│   ├── admin/                   # Back-office (layout protégé : agent/admin)
│   │   ├── page.tsx             # Vue d'ensemble
│   │   ├── demandes/            # Liste + détail d'une demande
│   │   ├── utilisateurs/        # Gestion des rôles (admin)
│   │   └── demarches/           # CRUD démarches + éditeur de champs (admin)
│   ├── dashboard/               # Espace client (layout protégé : client uniquement)
│   │   ├── page.tsx             # Mes demandes
│   │   ├── nouvelle-demande/    # Choix d'une démarche + formulaire dynamique
│   │   ├── demandes/[id]/       # Détail d'une demande
│   │   └── paiement/[reference] # Guichet de paiement (simulation sandbox)
│   ├── services/[slug]/         # Fiche publique d'une démarche
│   ├── abonnements/             # Offres d'abonnement (client component)
│   ├── conseil-juridique/       # Formulaire de question juridique
│   ├── modeles-juridiques/      # Générateur de modèles (données codées en dur)
│   ├── assistant/               # « Assistant » par mots-clés (factice)
│   ├── simulateur/, quiz-forme-juridique/   # Outils 100 % client
│   ├── ressources/              # Articles (DB + repli codé en dur)
│   ├── mon-entreprise/          # Liste des sociétés de l'utilisateur
│   ├── sign-in/, sign-up/       # Authentification
│   └── cgu/, confidentialite/, mentions-legales/
├── components/                  # Composants métier + components/ui (shadcn / Base UI)
├── lib/
│   ├── auth.ts / auth-client.ts # Config Better Auth serveur / client
│   ├── session.ts               # getSessionUser / requireUser
│   ├── roles.ts                 # RBAC (rôles, permissions)
│   ├── status.ts                # Statuts de demande, types de champs, formatPrice
│   ├── fedapay.ts               # Création de transaction + validation de paiement
│   ├── email.ts                 # Envoi via Resend
│   ├── audit.ts                 # Écriture du journal d'audit
│   ├── queries.ts               # Requêtes publiques (catalogue)
│   └── db/                      # Pool pg, schéma Drizzle, seed
├── drizzle/                     # Migrations SQL générées + snapshots
├── public/                      # hero-legal.png (1,4 Mo), compliant.svg (93 Ko)
├── vercel.json                  # Cron 02:00 UTC → /api/cron/data-retention
└── next.config.mjs              # ⚠ images non optimisées (ignoreBuildErrors retiré en Phase 0)
```

**Principes en place**

- Lecture des données directement dans les Server Components (Drizzle), mutations par **server actions** appelées depuis des client components.
- Protection des espaces par les **layouts** (`app/admin/layout.tsx`, `app/dashboard/layout.tsx`) **et** par des contrôles dans chaque action. Il n'y a pas de `proxy.ts` (ex-`middleware.ts`) ; c'est acceptable puisque les contrôles serveur sont faits, mais voir §7 et §8 pour les trous.
- Le personnel (agent/admin) est redirigé de `/dashboard` vers `/admin` : un membre du personnel ne peut pas créer de demande en tant que client.

**Remarques d'architecture**

- La logique métier est éparpillée : une partie dans `lib/`, une partie dans `app/actions/`, une partie directement dans les pages (ex. action serveur inline `handleSimulateSuccess` dans `app/dashboard/paiement/[reference]/page.tsx:47`). À terme, regrouper par domaine (`lib/requests/`, `lib/payments/`, …) avec une couche « service » testable.
- `app/actions/admin.ts` exporte `requireStaff` et `requireAdmin` depuis un fichier `"use server"` : **toute fonction exportée d'un tel fichier devient un point d'entrée HTTP appelable**. Ici c'est sans gravité (elles ne font que vérifier), mais il faut déplacer ces helpers dans `lib/` (avec `import "server-only"`).
- Aucune validation de schéma des entrées (pas de Zod/Valibot) : les server actions font confiance aux types TypeScript, qui **n'existent plus à l'exécution**.

---

## 4. Modèle de données

Défini dans `lib/db/schema.ts`. Les tables Better Auth gardent des noms de colonnes en camelCase (imposé par Better Auth).

| Table | Rôle | Utilisée ? |
|---|---|---|
| `user`, `session`, `account`, `verification`, `twoFactor` | Better Auth (+ colonne `role` ajoutée sur `user`) | Oui |
| `document_type` | Démarche du catalogue (nom, slug, prix XOF, actif ; contenu de la page publique et référencement depuis le plan F2) | Oui |
| `document_field` | Champs dynamiques d'une démarche (type, requis, options ; étape, groupe, condition `visibleIf`, phase, aide à la saisie depuis le plan B) | Oui |
| `document_step`, `document_field_group` | Étapes du questionnaire et blocs répétables (« Associé 1, 2… ») d'une démarche (ajout 10/12/2026, plan B) | Oui |
| `request` | Demande d'un client (référence, statut, `paymentStatus`, assignation, `legalHold`) | Oui (`paymentStatus` jamais mis à jour hors webhook, jamais affiché) |
| `request_value` | Valeurs saisies / fichiers d'une demande (`itemIndex` pour les blocs répétables, plan B) | Oui |
| `request_event` | Historique d'une demande | Oui |
| `request_deliverable` | Documents finaux livrés au client (ajout 09/12/2026, plan A1) | Oui |
| `request_message`, `request_message_notification` | Messagerie client ↔ personnel par demande, et dernier e-mail envoyé par destinataire (ajout 09/12/2026, plan A3) | Oui (pièces jointes non utilisées) |
| `document_type_template`, `request_act` | Modèles d'actes rattachés à une démarche (correspondance marqueur → champ) et actes générés en brouillon sur une demande, publiés comme documents finaux (ajout 10/12/2026, plan E1) | Oui |
| `testimonial`, `team_member` | Témoignages réels (avec date et preuve du consentement de l'auteur) et équipe de « Qui sommes-nous » (ajout 11/12/2026, plan F3) | Oui |
| `company` | Sociétés d'un utilisateur | Partiellement (créée automatiquement à la souscription) |
| `invoice`, `invoice_counter` | Reçus des paiements approuvés, numérotés `LDB-AAAA-NNNNNN` par année (ajout 09/12/2026, plan A2) | Oui |
| `payment` | Transactions FedaPay | Oui (abonnements uniquement) |
| `subscription` | Abonnements | Oui (sans gestion d'échéance) |
| `audit_log` | Journal d'audit | Partiellement (paiement, accès document, cron) |
| `legal_advice` | Tickets de conseil juridique | Écriture seulement — **aucun écran de traitement** |
| `legal_template` | Modèles d'actes | Oui (bibliothèque publique ; modèles non publiés servant à la génération des actes, plan E1) |
| `obligation` | Calendrier des obligations | **Non utilisée** |
| `resource_article` | Articles | Lecture seulement (pas d'admin) |

**Statuts de demande** (`lib/status.ts`) : `draft → submitted → in_review → need_info ↔ submitted → completed | rejected`. Ces transitions ne sont **imposées nulle part** côté serveur (voir §8).

**Faiblesses du schéma**

- Clés étrangères absentes sur la plupart des tables applicatives : `request.userId`, `request.documentTypeId`, `request_value.requestId/fieldId`, `request_event.requestId`, `document_field.documentTypeId`, `payment.userId`, `payment.subscriptionId`, `legal_advice.userId`, `company.userId`. Risque de lignes orphelines et pas de suppression en cascade.
- Statuts, rôles, types de champs, plans stockés en `text` libre, sans `CHECK` ni `pgEnum`.
- Index manquants sur les colonnes filtrées en permanence : `request.userId`, `request.status`, `request_value.requestId`, `request_event.requestId`, `document_field.documentTypeId`, `payment.subscriptionId`.
- `subscription.status` a pour valeur par défaut `"active"` (`lib/db/schema.ts:288`) : une insertion qui oublie le statut crée un abonnement actif non payé. Mettre `"pending"`.
- `document_field.options` : commentaire « JSON string » mais l'éditeur et le formulaire utilisent une liste séparée par des virgules (voir §8.4).
- `updatedAt` n'a pas de `$onUpdate` : il faut penser à le mettre à jour à la main partout.

---

## 5. Flux métier principaux

### 5.1 Authentification
- E-mail + mot de passe (Better Auth), connexion automatique après inscription, sessions de 7 jours.
- 2FA TOTP : le plugin est actif et l'écran de connexion gère le code (`components/auth-form.tsx:38-66`), **mais aucun écran ne permet d'activer la 2FA** → fonctionnalité inutilisable.
- Pas de vérification d'e-mail, pas de « mot de passe oublié » (aucun `sendResetPassword` configuré).
- Redirection `next` après connexion protégée contre les redirections ouvertes (`auth-form.tsx:18`). ✅

### 5.2 Démarche client
1. Le client choisit une démarche (`/dashboard/nouvelle-demande`).
2. L'assistant en étapes (`components/request-wizard/`, plan B) valide chaque étape avec la logique partagée (`lib/form-logic.ts`, `lib/request-schema.ts`), sauvegarde le brouillon à chaque changement d'étape (`saveDraftStepAction`), téléverse les fichiers via `/api/uploads`, puis appelle `createRequest` / `updateRequest` depuis le récapitulatif ; le serveur revalide tout et ignore les champs masqués.
3. Les agents traitent la demande dans `/admin/demandes/[id]` (assignation, statut, message).
4. Le client consulte l'historique et télécharge ses pièces via `/api/documents/[id]`.

### 5.3 Abonnement et paiement
1. `/abonnements` → `createSubscriptionPaymentAction(plan)` : verrou consultatif Postgres, création de la société et de l'abonnement `pending`, puis création de la transaction FedaPay **dans la même transaction SQL**.
2. Redirection vers l'URL FedaPay (ou, en sandbox sans clé, vers la page de simulation `/dashboard/paiement/[ref]?simulated=true`).
3. Le webhook `/api/webhooks/fedapay` vérifie la signature, le montant, la devise, puis `processPaymentSuccess` passe le paiement en `approved`, active l'abonnement, émet le reçu (`lib/invoices.ts`, même transaction) et envoie un e-mail. Reçu PDF à la demande : `/api/invoices/[id]`.

### 5.4 Rétention des données (cron quotidien)
`/api/cron/data-retention` (protégé par `CRON_SECRET`) : supprime les pièces, les documents finaux et les messages des demandes clôturées depuis 5 ans, anonymise les comptes inactifs depuis 3 ans, supprime les paiements de plus de 10 ans (et leur reçu, en cascade), en respectant `legalHold`. Traite **au plus 500 éléments par catégorie et par jour**.

---

## 6. Résultats des vérifications automatiques

| Vérification | Résultat |
|---|---|
| `pnpm build` | ✅ Succès, types vérifiés (`ignoreBuildErrors` retiré en Phase 0) |
| `npx tsc --noEmit` | ✅ 0 erreur après la Phase 0 (15 au moment de l'audit : 14 × `asChild`, 1 × `fedapay`) |
| `pnpm lint` | ❌ Inutilisable : le script appelle `eslint` mais ESLint n'est ni installé ni configuré |
| Tests | ❌ Aucun test, aucun framework de test |
| `pnpm audit --prod` | ✅ 1 modérée après la Phase 0 (142 au moment de l'audit : 8 critiques, 55 hautes, 67 modérées, 12 faibles, détail en annexe A) |
| `pnpm outdated` | Next 16.3.0 → 16.4.6, better-auth 1.6.26 → 1.7.29, @base-ui/react 1.5 → 1.9, shadcn 4.10 → 4.23, React 19.2.4 → 19.3.1 |
| `node_modules` local | Désynchronisé du lockfile au moment de l'audit (`fedapay` manquant, réinstallé automatiquement par `pnpm build`) |

---

## 7. Constats de sécurité

Échelle : 🔴 Critique · 🟠 Haute · 🟡 Moyenne · 🔵 Faible.

### S1 🔴 Dépendances avec vulnérabilités critiques — ✅ corrigé (Phase 0)
- **next 16.3.0** : plusieurs RCE non authentifiées (Image Optimization API, `use cache`, `next/og`), SSRF dans l'optimiseur d'images, déni de service via server actions. Corrigé en **≥ 16.4.1**.
- **better-auth 1.6.26** : « OAuth state can be used as a Magic Link to sign in as another user » (critique), « OAuth Proxy lets an attacker sign in as another user » (haute). Le projet n'utilise pas OAuth, ce qui réduit l'exposition, mais la mise à jour **≥ 1.7.7** est indispensable.
- **fedapay 1.2.5** embarque `axios` 0.2x (12 hautes : fuite d'identifiants, pollution de prototype, SSRF) et `follow-redirects`. Le SDK n'est utilisé que pour `Webhook.constructEvent` : **le remplacer par une vérification HMAC-SHA256 écrite à la main** (quelques lignes avec `node:crypto` et `timingSafeEqual`) et supprimer la dépendance.
- **shadcn** est en `dependencies` alors que c'est un **CLI** de génération : il apporte en production `@modelcontextprotocol/sdk`, `express`, `hono`, `proxy-addr` (critique), etc. Le passer en `devDependencies` (ou le lancer via `pnpm dlx shadcn`).
- `@vercel/blob` 2.7 → `undici` vulnérable : mettre à jour.

**Action** : `pnpm up next@latest better-auth@latest @vercel/blob@latest`, déplacer `shadcn`, supprimer `fedapay`, puis relancer `pnpm audit --prod`.

### S2 🟠 XSS stockée via les pièces jointes — ✅ corrigé (Phase 0, hors domaine séparé)
- `app/actions/upload.ts:8-21` : seule la taille est contrôlée. **Aucune liste blanche de types** : un client peut envoyer un `.html` ou un `.svg` contenant du JavaScript.
- `app/api/documents/[id]/route.ts:59-66` renvoie le fichier **depuis le domaine de l'application** avec le `Content-Type` et le `Content-Disposition` d'origine. Si le blob est servi en `inline` (à vérifier, c'est le comportement par défaut de Vercel Blob pour la plupart des types), le script s'exécute dans la session de **l'agent ou de l'admin** qui ouvre la pièce → prise de contrôle du back-office (changement de rôles, etc.).
- **Correctif** :
  1. Liste blanche stricte côté serveur (PDF, JPEG, PNG, éventuellement DOCX), vérification des *magic bytes* et pas seulement de l'extension.
  2. Dans la route, forcer `Content-Disposition: attachment; filename*=UTF-8''…` et un `Content-Type` issu de la liste blanche, ajouter `Content-Security-Policy: default-src 'none'; sandbox`.
  3. Idéalement servir les fichiers depuis un domaine séparé.

### S3 🟠 HTML non échappé dans les articles — ✅ corrigé (Phase 2)
`app/ressources/[slug]/page.tsx:119` : `dangerouslySetInnerHTML={{ __html: content }}` avec du contenu venant de la base. Il n'y a pas encore d'interface d'édition d'articles, mais le jour où il y en aura une (ou en cas d'injection SQL ailleurs), c'est une XSS sur une page publique. Rendre le contenu en Markdown via une bibliothèque qui assainit (`react-markdown` sans `rehype-raw`, ou `sanitize-html`/DOMPurify côté serveur).

### S4 🟠 Entrées des server actions non validées — ✅ corrigé (Phases 0 et 1)
Les types TypeScript ne protègent rien à l'exécution ; une server action est un endpoint POST public que n'importe qui peut appeler avec n'importe quelle charge.
- `adminUpdateUserRole` (`app/actions/admin.ts:216-236`) accepte **n'importe quelle chaîne** comme rôle. Un admin (ou un compte admin compromis) peut écrire un rôle inconnu qui casse silencieusement les permissions. Valider contre `ROLES`.
- `adminUpdateRequestStatus` (`admin.ts:143-170`) accepte n'importe quel statut, y compris `draft`, et aucune machine à états n'est vérifiée.
- `adminSaveDocumentFields` (`admin.ts:362-397`) : `fieldType` libre, `fieldKey` non contrôlé (doublons possibles).
- `createRequest` (`app/actions/requests.ts:24-89`) :
  - `fieldId`/`fieldKey` ne sont **pas vérifiés** comme appartenant à la démarche : un client peut insérer des valeurs arbitraires.
  - `fileUrl` est **fourni par le client** (`requests.ts:67-77`) : il peut référencer n'importe quel blob du store (par exemple la pièce d'un autre client si l'URL a fuité), qui sera ensuite servi par `/api/documents`. La librairie limite l'hôte à `*.blob.vercel-storage.com`, donc pas de fuite du jeton vers un domaine tiers, mais l'association est contournable. **Correctif** : vérifier que le chemin du blob commence par `requests/${user.id}/`, ou mieux, enregistrer les téléversements dans une table et ne transmettre qu'un identifiant.
  - Pas de limite de longueur sur les textes.
- `createLegalAdviceAction` : `category` libre, pas de limite de longueur ni de limitation de débit (spam possible).
- **Correctif global** : ajouter **Zod** (ou Valibot) et valider chaque entrée de server action.

### S5 🟡 Paiement simulé utilisable dès que l'environnement est « sandbox » — ✅ corrigé (Phase 0)
`app/dashboard/paiement/[reference]/page.tsx:25-27` : en `FEDAPAY_ENVIRONMENT=sandbox`, **n'importe quel utilisateur** peut valider son propre paiement avec `?simulated=true`, même quand une vraie clé sandbox est configurée. C'est voulu en développement, mais une mauvaise variable d'environnement en production rend tous les abonnements gratuits. Conditionner aussi à `NODE_ENV !== "production"` (ou à un drapeau explicite `ALLOW_SIMULATED_PAYMENTS=true`) et à l'absence de `secretKey`.

### S6 🟡 Authentification incomplète — ✅ corrigé (Phase 1)
`lib/auth.ts` :
- Pas de vérification d'e-mail (`requireEmailVerification`), pas de réinitialisation de mot de passe.
- Politique de mot de passe minimale (8 caractères, contrôle seulement côté client).
- Limitation de débit Better Auth en mémoire par défaut : **inefficace en serverless** (chaque instance a son compteur). Configurer `rateLimit: { storage: "database" }` ou un stockage Redis/Upstash.
- `trustedOrigins` et `baseURL` contiennent des restes de v0 (`V0_RUNTIME_URL`) ; ajouter le domaine de production personnalisé et nettoyer.
- En développement, les cookies sont forcés en `SameSite=None; Secure` pour l'iframe v0 (`lib/auth.ts:31-42`) : inutile hors v0, à supprimer.
- 2FA activable seulement en théorie (pas d'écran). Pour un back-office qui manipule des pièces d'identité, **rendre la 2FA obligatoire pour les rôles agent/admin**.

### S7 🟡 Journal d'audit incomplet — ✅ corrigé (Phase 1)
`lib/audit.ts` existe mais n'est appelé que pour les paiements, l'accès aux documents et le cron. **Les actions sensibles ne sont pas journalisées** : changement de rôle, changement de statut, assignation, création/modification de démarches et de champs. L'adresse IP n'est relevée qu'à un seul endroit. Il n'y a pas non plus d'écran de consultation du journal.

### S8 🟡 Absence d'en-têtes de sécurité — ✅ corrigé (Phase 1, CSP sans nonce)
Aucun `Content-Security-Policy`, `Strict-Transport-Security`, `X-Frame-Options`/`frame-ancestors`, `Referrer-Policy`, `Permissions-Policy`. Les ajouter via `headers()` dans `next.config.mjs` (ou `proxy.ts`).

### S9 🔵 Divers
- `generateReference` (`requests.ts:9-13`) utilise `Math.random` sur 6 caractères : collisions possibles (≈ 2 milliards de combinaisons par an, mais l'erreur d'unicité n'est pas gérée et casse la création). Utiliser `crypto.randomUUID()` ou `nanoid` + nouvelle tentative.
- E-mails HTML construits par concaténation (`lib/fedapay.ts:270-274`) : sans danger aujourd'hui (pas de donnée utilisateur dedans), mais à faire évoluer vers des gabarits échappés (`react-email`).
- `.env` est bien ignoré par git et n'a jamais été commité ✅. Le fichier modèle s'appelle `.env.exemple` (convention : `.env.example`).
- `processPaymentSuccess` est appelée par le webhook même si l'événement concerne un paiement déjà `declined`/`canceled` : il repasse en `approved`. Acceptable (FedaPay fait foi), mais à documenter.

---

## 8. Bugs fonctionnels

### B1 🔴 Téléversement impossible au-delà de 1 Mo — ✅ corrigé (Phase 0)
`app/actions/upload.ts` reçoit le fichier par **server action**. Next.js limite le corps des server actions à **1 Mo par défaut** (`serverActions.bodySizeLimit`) ; la vérification « 10 Mo » du code n'est jamais atteinte. Sur Vercel, la limite de charge utile d'une fonction est en plus de 4,5 Mo.
**Correctif recommandé** : téléversement direct navigateur → Vercel Blob avec `@vercel/blob/client` (`upload()` + route `handleUpload` qui contrôle l'auth, le type et la taille via `onBeforeGenerateToken`). Ça règle aussi une partie de S2 et S4.

### B2 🔴 Utilisation de `asChild` avec Base UI (14 occurrences) — ✅ corrigé (Phase 0)
Les composants `components/ui/*` sont la variante **Base UI** de shadcn, qui utilise la prop `render`, pas `asChild` (Radix). Résultat : `asChild` est transmis au DOM, on obtient `<button><a>…</a></button>` (HTML invalide, double focus clavier, avertissements React, comportements de clic imprévisibles).
Fichiers : `app/page.tsx:36,39`, `app/admin/page.tsx:79,106,123,132,139`, `app/admin/demandes/page.tsx:77`, `app/dashboard/page.tsx:29,53`, `app/services/[slug]/page.tsx:88`, `app/assistant/page.tsx:144`, `app/ressources/[slug]/page.tsx:98`, `components/user-menu.tsx:54`.
**Correctif** : `<Button render={<Link href="…" />}>…</Button>` (comme déjà fait dans `site-header.tsx:66` et `mon-entreprise/page.tsx:51`) ou `<Link className={buttonVariants(...)}>`. Puis **retirer `ignoreBuildErrors`** de `next.config.mjs`.

### B3 🔴 Paiement bloqué définitivement après une erreur réseau — ✅ corrigé (Phase 0)
`lib/fedapay.ts:49-75` : si un paiement `pending` existe **sans `transactionId`** (création interrompue : erreur 5xx de FedaPay ligne 151, exception réseau ligne 186-191, réponse invalide ligne 159), chaque nouvel essai renvoie « La transaction FedaPay est en cours d'initialisation » **indéfiniment**. L'utilisateur ne peut plus jamais souscrire.
**Correctif** : expirer les paiements `pending` sans `transactionId` au-delà de quelques minutes (les passer en `canceled`, éventuellement après une recherche FedaPay par `merchant_reference`), et ajouter un délai d'expiration (`AbortSignal.timeout`) aux `fetch` FedaPay, qui n'en ont pas.

### B4 🟠 Options des listes déroulantes incohérentes — ✅ corrigé (Phase 1)
- Le seed enregistre `options` en **JSON** (`lib/db/seed.ts:54` → `["Établissement","SUARL",…]`).
- L'éditeur admin et le formulaire client lisent une **liste séparée par des virgules** (`components/request-form.tsx:134`).
→ La démarche « Création d'entreprise » du seed affiche des options du type `["Établissement"`. Choisir un format (JSON conseillé, colonne `jsonb`) et migrer.

### B5 🟠 Remplacement des champs non transactionnel et destructeur — ✅ corrigé (Phase 1)
`adminSaveDocumentFields` (`app/actions/admin.ts:376-393`) supprime tous les champs puis réinsère : 
- sans transaction (une erreur au milieu laisse la démarche sans champs) ;
- les nouveaux champs ont de **nouveaux identifiants**, donc les `request_value.fieldId` des demandes existantes pointent dans le vide : les libellés disparaissent de l'historique (repli sur `fieldKey`).
**Correctif** : mise à jour différentielle (update/insert/delete par id) dans `db.transaction`, ou suppression logique.

### B6 🟠 Aucune opération multi-écritures n'est transactionnelle — ✅ corrigé (Phase 1)
`createRequest` (3 insertions), `submitRequest`, `adminUpdateRequestStatus`, `adminAssignRequest`, `processPaymentSuccess` (paiement + demande + abonnement + audit) : en cas d'erreur intermédiaire, la base reste incohérente. Envelopper dans `db.transaction`.

### B7 🟠 `/mon-entreprise` plante pour un visiteur non connecté — ✅ corrigé (Phase 1)
Le lien « Mon espace entreprise » est affiché à tout le monde dans l'en-tête (`components/site-header.tsx:50-55`), mais la page appelle `requireUser()` (`app/mon-entreprise/page.tsx:14`) qui **lève une exception** → erreur 500 au lieu d'une redirection vers `/sign-in`. Même problème potentiel pour tout appel à `requireUser` hors d'un layout protégé. Utiliser `getSessionUser()` + `redirect()` (ou `unauthorized()` de Next 16) dans les pages.

### B8 🟡 L'en-tête public ignore la session — ✅ corrigé (Phase 1)
`SiteHeader` affiche toujours « Connexion », même connecté ; aucun accès au menu utilisateur depuis les pages publiques.

### B9 🟡 Le cycle « Infos requises » est inutilisable — ✅ corrigé (Phase 2)
Quand un agent passe une demande en `need_info`, le client ne peut **que re-soumettre** (`app/dashboard/demandes/[id]/page.tsx:54-62`) : impossible de corriger un champ ou d'ajouter une pièce. Il manque un écran d'édition des brouillons / demandes en `need_info`.

### B10 🟡 Aucune notification au client — ✅ corrigé (Phase 2)
Les changements de statut et les messages d'agent ne déclenchent aucun e-mail (`lib/email.ts` n'est utilisé que pour la confirmation de paiement).

### B11 🟡 Redirection vers une URL externe avec `router.push` — ✅ corrigé (Phase 1)
`app/abonnements/page.tsx:88` : `router.push(res.paymentUrl)` avec une URL FedaPay absolue. Utiliser `window.location.assign()` pour une navigation externe fiable.

### B12 🔵 Divers
- `app/dashboard/demandes/[id]/page.tsx:26` et `nouvelle-demande/page.tsx:21` : `(await getSessionUser())!` — l'assertion non nulle repose implicitement sur le layout.
- `formatPrice` affiche « Gratuit » pour un prix nul : vérifier que c'est souhaité pour toutes les démarches.
- L'abonnement mensuel n'a **ni date de fin, ni renouvellement, ni expiration** (`endDate` jamais renseignée) : un seul paiement = abonnement actif à vie.
- La tâche de rétention ne traite que 500 éléments par catégorie et par jour ; si l'arriéré grossit, il ne se résorbe jamais. Boucler jusqu'à épuisement (avec un budget de temps).

---

## 9. Fonctionnalités incomplètes ou factices

| Module | État réel | Ce qu'il manque |
|---|---|---|
| **Paiement des démarches** | Les démarches ont un prix affiché, `request.paymentStatus` existe, mais **aucun appel à `createFedaPayTransaction` pour une demande**. Les demandes sont traitées sans paiement. | Parcours de paiement à la soumission, affichage du statut de paiement, blocage du traitement tant que non payé |
| **Abonnements** | Paiement OK, activation OK | Échéance, renouvellement, résiliation, écran « mon abonnement », droits associés au plan *(✅ droits appliqués au lot G : `lib/entitlements.ts`, quota de consultations, formalités incluses, priorité du back-office, promesses alignées dans `lib/plans.ts`)* |
| **Conseil juridique** | Le formulaire enregistre un ticket `legal_advice` | Aucun écran pour les agents (liste, réponse, statut), aucun écran client pour lire la réponse |
| **Modèles juridiques** | Modèles **codés en dur** dans `app/modeles-juridiques/page.tsx`, export `.txt` | Utiliser la table `legal_template`, admin des modèles, export PDF/DOCX, modèles payants (`isFree`/`price` inutilisés) |
| **Assistant** | Correspondance de mots-clés avec un `setTimeout` (`app/assistant/page.tsx:60-95`) | Vrai assistant (LLM) ou renommer en « FAQ guidée » pour ne pas tromper l'utilisateur |
| **Mon entreprise** | Liste les sociétés ; la seule société créée est générée automatiquement à la souscription (« Entreprise de {nom} », SARL) | Création/édition d'une société, RCCM/IFU, lien avec les demandes (`request.companyId` jamais renseigné) |
| **Obligations** | Table `obligation` inutilisée | Tout |
| **Ressources** | Lecture DB + articles de repli codés en dur | Back-office d'édition, rendu Markdown sûr |
| **2FA** | ✅ Écran `/compte/securite`, codes de secours, obligatoire pour le personnel (Phase 1) | — |
| **Mot de passe oublié / vérification d'e-mail** | ✅ (Phase 1) | Gabarits d'e-mails soignés |
| **Premier administrateur** | ✅ `pnpm admin:create` (Phase 0) | — |
| **Seed** | ✅ `pnpm db:seed` fonctionne (Phase 0) | — |
| **Journal d'audit** | ✅ Actions admin couvertes, écran `/admin/journal` (Phase 1) | — |

---

## 10. Qualité du code et dette technique

**Bon**
- Code lisible, nommage clair, commentaires utiles, interface entièrement en français.
- Server Components par défaut, `"use client"` limité aux composants interactifs.
- APIs asynchrones de Next 15+ correctement utilisées (`await params`, `await headers()`).
- `useSearchParams` correctement entouré de `<Suspense>` (`app/sign-in/page.tsx`).
- Garde-fous intéressants : verrou consultatif Postgres pour éviter les doubles abonnements, index unique partiel « un seul abonnement pending par société ».

**À corriger**
1. **`typescript.ignoreBuildErrors: true`** (`next.config.mjs:12`) : à supprimer dès que B2 est corrigé. C'est le garde-fou principal du projet. *(✅ supprimé en Phase 0.)*
2. **Pas de validation d'exécution** des entrées (voir S4) → introduire Zod.
3. **Pas de transactions** (voir B6).
4. **Gestion d'erreurs** : les server actions lèvent des `Error` dont le message est affiché tel quel au client ; en production Next masque ces messages, donc l'utilisateur verra un message générique. Adopter un format de retour uniforme `{ ok: true, data } | { ok: false, code, message }` (déjà amorcé dans `subscription.ts` et `legal-advice.ts`, mais pas ailleurs).
5. **Pas de `error.tsx`, `global-error.tsx`, `not-found.tsx`** : les erreurs affichent la page par défaut de Next.
6. **`try/catch` qui avalent tout** (`app/ressources/[slug]/page.tsx:72-81`, `mon-entreprise/page.tsx:16-19`) : masquent les pannes de base de données ; journaliser au minimum.
7. **Doublons de constantes** : prix des plans à la fois dans `app/abonnements/page.tsx` (affichage) et `app/actions/subscription.ts` (`PLAN_PRICES`) → une seule source de vérité dans `lib/plans.ts`.
8. **Données de contenu dans le code** (modèles, articles de repli, réponses de l'assistant) : à déplacer en base ou dans des fichiers de contenu.
9. **Restes de génération** : `generator: 'v0.app'`, `V0_RUNTIME_URL`, nom de paquet `my-project`, `pnpm.onlyBuiltDependencies` mentionnant `msw` (non utilisé) dans `package.json` **et** `allowBuilds` dans `pnpm-workspace.yaml`, `overrides` sur `hono` (dépendance transitive du CLI shadcn).
10. **Helpers d'autorisation exportés depuis un fichier `"use server"`** (voir §3).
11. Fichier `tsconfig.tsbuildinfo` de 600 Ko à la racine (ignoré par git, sans gravité).

---

## 11. Performance

- **Requêtes séquentielles** : `adminGetStats` (`app/actions/admin.ts:36-79`) enchaîne 7 requêtes `count` l'une après l'autre → une seule requête `GROUP BY status` ou `Promise.all`. *(règle `async-parallel`)*
- **N+1** : `adminGetDocumentTypes` (`admin.ts:239-258`) fait une requête par démarche → `LEFT JOIN` + `GROUP BY`.
- `adminGetRequestDetail` charge **tous les utilisateurs** pour filtrer les agents en JavaScript (`admin.ts:120-130`) → filtrer en SQL (`inArray(user.role, ["admin","agent"])`).
- Listes sans pagination : `adminGetRequests`, `adminGetUsers`, `getMyRequests`.
- **Session non mémoïsée** : `getSessionUser()` est appelée dans le layout puis dans la page (2 lectures de session + 2 lectures utilisateur par requête) et peut **écrire** en base (`lib/session.ts:34-40`). L'envelopper dans `React.cache()`. *(règle `server-cache-react`)*
- **Images** : `images.unoptimized: true` + `public/hero-legal.png` de **1,4 Mo** affichée en héros → LCP dégradé sur mobile (public béninois souvent en 3G/4G). Réactiver l'optimisation (après mise à jour de Next, cf. S1) ou convertir en WebP/AVIF ~150 Ko. Le favicon SVG fait 93 Ko.
- Pool `pg` créé sans limites (`lib/db/index.ts`) : en serverless, utiliser l'URL **poolée** du fournisseur (PgBouncer / Neon pooler) et `max` faible, ou le pilote `@neondatabase/serverless` si la base est chez Neon.
- Appel HTTP FedaPay **à l'intérieur d'une transaction SQL** qui tient un verrou (`app/actions/subscription.ts:33-82`) : la connexion est bloquée pendant toute la durée de l'appel externe. Découper : transaction courte pour réserver → appel FedaPay hors transaction → mise à jour.

---

## 12. UI, accessibilité et cohérence visuelle

- Le commit `381bc6d` a migré vers des jetons de couleur sémantiques, **mais 104 occurrences de couleurs codées en dur** (`slate-*`, `emerald-*`) subsistent dans 12 fichiers, dont `app/dashboard/paiement/[reference]/page.tsx`, `app/ressources/*`, `app/admin/*`, `components/demarches-manager.tsx`, `components/user-role-select.tsx`. Ces écrans sont **illisibles ou incohérents en mode sombre**.
- Classes `prose` utilisées (`ressources/[slug]/page.tsx:118`) sans le plugin `@tailwindcss/typography` installé → sans effet.
- Les `<select>` natifs du back-office (`request-admin-controls.tsx`, `user-role-select.tsx`) ne suivent pas le design system (il existe un `components/ui/select.tsx`).
- Accessibilité : bons réflexes (`aria-label`, `aria-current`, `aria-hidden` sur les icônes, `lang="fr"`). À corriger : `<button>` contenant des `<a>` (B2), le champ fichier n'a pas de `<label htmlFor>` associé à son `id`, le guichet de paiement présente des « cartes » de choix non interactives (`paiement/[reference]/page.tsx:103-110`).
- `next-themes` est installé mais aucun `ThemeProvider` ni bouton de thème : le thème suit seulement le système.

> Revérifié le 11/12/2026 : couleurs codées en dur (0 occurrence), classes `prose` (0) et `<select>` natifs (0) sont résolus. Le point `next-themes` est traité au §12 bis (13).

### 12 bis. Audit UI/UX et bonnes pratiques (11/12/2026)

Grille appliquée : *Web Interface Guidelines* (Vercel), *accessibility* (WCAG 2.2), *next-best-practices* et *vercel-react-best-practices*. Audit statique du code ; aucun Lighthouse ni lecteur d'écran n'a été lancé.

**Déjà conformes** : jetons de couleur sémantiques partout, boutons-icônes tous nommés (`aria-label`), repères `<main>` présents (`DashboardShell`, layout admin, pages publiques), un `<h1>` par page, `lang="fr"`, `color-scheme` et `theme-color` clair/sombre, `error.tsx` / `global-error.tsx` / `not-found.tsx`, `getSessionUser` et `getDocumentTypeBySlug` mémoïsés (`React.cache`), requêtes des pages parallélisées (`Promise.all`), image du héros en WebP, optimisation `next/image` active.

**Priorité haute**
1. ✅ *Corrigé le 11/12/2026 (`lib/format.ts`, test `tests/unit/format.test.ts`).* **Dates au fuseau du serveur** : 40 appels `toLocaleDateString` / `toLocaleString("fr-FR")` sans `timeZone` dans `app/` (ex. `app/dashboard/demandes/[id]/page.tsx:54`, `app/admin/demandes/page.tsx:83`). Rendus côté serveur (UTC), ils affichent la veille pour une action faite entre 00 h et 01 h à Porto-Novo, alors que `lib/act-template.ts`, `lib/account-data.ts` et le quota d'abonnement utilisent déjà `Africa/Porto-Novo`. → un module `lib/format.ts` (`formatDate`, `formatDateTime`, `formatMoney` via `Intl.*`, fuseau `Africa/Porto-Novo`) utilisé partout.
2. ✅ *Corrigé : lien « Aller au contenu » dans `app/layout.tsx`, `id="contenu"` sur chaque `<main>` (pages de connexion comprises).* **Pas de lien d'évitement** (WCAG 2.4.1) : ajouter « Aller au contenu » en tête de `SiteHeader`, `DashboardShell` et du layout admin, et `id="contenu"` sur `<main>`.
3. ✅ *Corrigé : règle globale dans `app/globals.css`.* **`prefers-reduced-motion` ignoré** : aucune règle `motion-reduce` ; animations `tw-animate-css` des dialogues et menus, `animate-spin`, barres de progression. → règle globale dans `app/globals.css`.
4. ✅ *Corrigé : `app/admin`, `app/dashboard`, `app/services/[slug]` (`components/page-skeleton.tsx`).* **Aucun `loading.tsx`** : pages dynamiques lisant la base (espace client, back-office, `services/[slug]`) sans retour visuel pendant la navigation, pénalisant en 3G/4G. → squelettes `loading.tsx` pour `dashboard/`, `admin/` et `services/[slug]/`.

**Priorité moyenne**
5. ✅ *Corrigé : pages serveur (métadonnées dans la page, layouts supprimés) + `legal-advice-form`, `subscribe-button`, `legal-form-quiz`, `creation-cost-simulator`.* **Pages entièrement client** : `app/conseil-juridique/page.tsx`, `app/abonnements/page.tsx`, `app/quiz-forme-juridique/page.tsx`, `app/simulateur/page.tsx` sont `"use client"` en entier (en-tête, textes, grille des plans compris). → page serveur + composant client limité au formulaire ou au quiz (moins de JS, contenu indexable sans hydratation).
6. ✅ *Corrigé : `useConfirm()` (`components/confirm-dialog.tsx`).* **Confirmations natives** : 8 `window.confirm` pour des actions destructives (`request-acts-admin.tsx:179-195`, `request-deliverables-admin.tsx:100`, `company-manager.tsx:282`). → composant `ConfirmDialog` basé sur `components/ui/dialog.tsx` (cohérent, stylé, mode sombre).
7. ✅ *Corrigé.* **`transition-all`** dans les composants métier (`app/page.tsx:152`, `app/abonnements/page.tsx:83`, `app/quiz-forme-juridique/page.tsx:141,152`, `components/service-card.tsx:20`, `components/template-library.tsx:104`, `request-wizard.tsx:525`) → lister les propriétés (`transition-[border-color,box-shadow]`, `transition-[width]`). Ne pas toucher `components/ui/*` (générés par shadcn).
8. ✅ *Corrigé.* **Focus** : `components/template-library.tsx:104` utilise `focus:outline-none focus:ring-2` → `focus-visible:`.
9. ✅ *Corrigé : toast dans `user-menu.tsx`, exception commentée dans `app/error.tsx`.* **`console.*`** contraire à la règle du projet : `components/user-menu.tsx:37` (à retirer, un toast suffit), `app/error.tsx:16` (client : acceptable, à documenter).

**Priorité basse**
10. ✅ *Corrigé.* Points de suspension `...` au lieu de `…` : `request-admin-controls.tsx:119,189`, `demarches-manager.tsx:269,289`, `conseil-juridique/page.tsx:151`.
11. ✅ *Corrigé.* `tabular-nums` absent sur les montants et colonnes chiffrées (tarifs, reçus, tableaux admin).
12. ✅ *Corrigé.* Éditeur Markdown (Tiptap) importé statiquement dans `article-editor.tsx` → `next/dynamic` (`ssr: false`) pour ne le charger qu'à l'édition.
13. ✅ *Corrigé : `ThemeProvider` (classe `.dark`) dans `app/layout.tsx` et sélecteur Clair / Sombre / Système (`components/theme-toggle.tsx`). Avant, le thème sombre défini dans `globals.css` ne s'activait jamais.* Bouton de thème clair/sombre.
14. ✅ *Corrigé le 11/12/2026.* **En-tête public trop large** : 8 liens + 3 boutons débordaient dès 1 280 px (logo sur deux lignes, « Connexion » hors écran). 4 liens principaux + menu « Plus » (Modèles d'actes, Simulateur, Ressources, FAQ) ; logo et actions non compressibles ; WhatsApp dans l'en-tête à partir de 1 536 px (toujours dans le menu mobile et le pied de page).

---

## 13. Base de données et migrations

- Deux migrations SQL générées (`drizzle/0000_tan_vanisher.sql`, `drizzle/0001_platform-security-retention.sql`) **mais** les scripts du `package.json` ne proposent que `db:push` et `db:generate` : il n'y a **pas de `db:migrate`**. Mélanger `push` et migrations conduit à des bases divergentes.
  → **Règle à adopter** : `drizzle-kit generate` pour créer une migration, `drizzle-kit migrate` pour l'appliquer (local, preview, production). Réserver `push` au prototypage jetable.
- `0001` contient une migration de données (annulation des abonnements pending en double) : bonne pratique ✅.
- Le schéma Better Auth est maintenu à la main dans `lib/db/schema.ts` alors que Better Auth est branché sur le **pool `pg` brut** (adaptateur Kysely), pas sur l'adaptateur Drizzle. Fonctionne, mais à chaque mise à jour de Better Auth il faudra vérifier les colonnes attendues (`npx @better-auth/cli generate` pour comparer).
- Pas de sauvegarde / restauration documentée.

---

## 14. Outillage, tests, CI et déploiement

| Élément | État | Recommandation |
|---|---|---|
| Lint | ✅ ESLint 9 + `eslint-config-next` (Phase 1) ; ✅ 0 avertissement (lot H) | — |
| Formatage | Prettier configuré, pas encore appliqué | `pnpm format` dans un commit dédié, puis `lint-staged` |
| Typecheck | ✅ Vérifié au build + `pnpm typecheck` (Phase 0) | Intégrer à la CI |
| Tests unitaires | ✅ Vitest (Phase 3) | Vitest : `lib/roles.ts`, `lib/status.ts`, `lib/fedapay.ts` (montants, idempotence), validation webhook |
| Tests d'intégration | ✅ Vitest + PostgreSQL (Phase 3) | Vitest + base Postgres éphémère (Testcontainers, ou branche Neon) pour les server actions |
| Tests E2E | ✅ Playwright (Phase 3) | Playwright : inscription → demande → traitement agent → téléchargement ; souscription en sandbox |
| CI | ✅ GitHub Actions (Phase 1) : lint, typecheck, migrations, build, audit | Ajouter les tests |
| Dépendances | ✅ Dependabot (Phase 1) | — |
| Observabilité | ✅ Logs JSON, `onRequestError`, `/api/health`, alertes e-mail (Phase 3) | Sentry (ou équivalent) + logs structurés ; alerte si le cron ou le webhook échoue |
| Environnements | `.env` unique | Variables Vercel par environnement (dev / preview / prod), base distincte par environnement |

**Déploiement Vercel — points d'attention**
- `CRON_SECRET` doit être défini dans Vercel (Vercel l'envoie automatiquement en `Authorization: Bearer`).
- `NEXT_PUBLIC_APP_URL` sert à construire l'URL de rappel FedaPay (`lib/fedapay.ts:136`) ; si elle manque en production, FedaPay rappellera `http://localhost:3000`.
- `BETTER_AUTH_URL` / `BETTER_AUTH_SECRET` obligatoires en production.
- Déclarer l'URL du webhook dans le tableau de bord FedaPay et y récupérer `FEDAPAY_WEBHOOK_SECRET`.

---

## 15. Conformité et données personnelles

La plateforme traite des données sensibles (pièces d'identité, casier judiciaire, données d'entreprise). Au Bénin, c'est encadré par le **Code du numérique (loi n° 2017-20)** et contrôlé par l'**APDP**.

- ✅ Pages légales présentes, politique de rétention décrite et réellement implémentée (cron), gel juridique.
- ⚠️ Vérifier que la page « Confidentialité » correspond exactement au code (durées 5 / 3 / 10 ans, sous-traitants : Vercel, Resend, FedaPay, hébergeur de la base) et mentionne les **transferts hors du Bénin** (Vercel/Resend sont hors UE/Afrique).
- ⚠️ Pas d'export ni de suppression de compte à la demande de l'utilisateur (droits d'accès et d'effacement).
- ⚠️ Les agents ont accès à **toutes** les demandes et pièces (`app/api/documents/[id]/route.ts:36-38`) : conforme au RBAC documenté, mais envisager de limiter les agents aux demandes qui leur sont assignées (`requests.view.assigned`), et de journaliser chaque consultation (déjà fait pour les téléchargements ✅).
- ⚠️ Vercel Analytics est chargé sans bandeau de consentement : vérifier la position de l'APDP (Vercel Analytics se présente comme sans cookie).

---

## 16. Plan d'action priorisé

### Phase 0 — Bloquant avant toute mise en production ✅ réalisée le 01/12/2026
1. ✅ **next 16.4.6**, **better-auth 1.7.29**, **@vercel/blob 2.9.0** ; `shadcn` en devDependencies ; SDK `fedapay` remplacé par `lib/fedapay-webhook.ts` (HMAC-SHA256 `t=…,s=…`, `timingSafeEqual`, tolérance 5 min) ; override pnpm `zod ^4.6.6` pour la dépendance transitive de `@vercel/blob`. `pnpm audit --prod` : **1 modérée** (esbuild, via `drizzle-kit` dépendance de better-auth, sans impact à l'exécution) au lieu de 142 (S1).
2. ✅ `/api/documents/[id]` : `Content-Disposition: attachment` forcé (nom de fichier assaini, `filename*` UTF-8), `Content-Type` limité à la liste blanche (sinon `application/octet-stream`), `Content-Security-Policy: default-src 'none'; sandbox`. Liste blanche PDF / JPEG / PNG dans `lib/uploads.ts` (S2).
3. ✅ 14 `asChild` remplacés par `render` (+ `nativeButton={false}` sur les `Button` rendus en lien) ; `ignoreBuildErrors` supprimé, `pnpm build` vérifie de nouveau les types (B2).
4. ✅ Téléversement direct navigateur → Vercel Blob (`@vercel/blob/client`, route `app/api/uploads`, jeton limité au préfixe `requests/<userId>/`, aux types autorisés, à 10 Mo et à 5 min). La server action `uploadFile` est supprimée. `createRequest` valide ses entrées avec Zod, n'accepte que les champs de la démarche (le `fieldKey` vient de la base), vérifie que chaque blob appartient à l'utilisateur et que ses *magic bytes* correspondent au type, puis écrit demande + valeurs + événement dans une transaction (B1, S4 pour `createRequest`, S9 référence via `crypto.randomBytes`).
5. ✅ `createFedaPayTransaction` : réservation du paiement sous verrou consultatif dans une courte transaction, appels FedaPay **hors transaction** avec `AbortSignal.timeout(15 s)` ; un paiement `pending` sans `transactionId` de plus de 15 min passe en `canceled` (journalisé `PAYMENT_INITIALIZATION_EXPIRED`) et un nouveau paiement est créé (B3).
6. ✅ Paiement simulé autorisé seulement si `FEDAPAY_ENVIRONMENT=sandbox`, **sans** `FEDAPAY_SECRET_KEY` **et** `NODE_ENV !== "production"` (`isSimulatedPaymentAllowed`), vérifié à la création du lien, à l'affichage et dans l'action (S5).
7. ✅ `pnpm db:seed` (`scripts/seed.ts`, charge `.env`) et `pnpm admin:create [email] [motDePasse] [nom]` (`scripts/create-admin.ts`, à défaut `ADMIN_MAIL`/`ADMIN_PASS`, mot de passe ≥ 12 caractères, journalisé). Le seed écrit désormais les options au format lu par l'UI (virgules) en attendant B4 (§9).

Reste à vérifier manuellement : un téléversement réel (> 1 Mo) et un paiement sandbox de bout en bout sur une base de développement ; le webhook avec une vraie signature FedaPay.

### Phase 1 — Fiabilité et sécurité ✅ réalisée le 02/12/2026
8. ✅ Toutes les server actions valident leurs entrées avec Zod et renvoient `{ ok: true, data } | { ok: false, error }` (`lib/actions.ts` › `runAction`, messages affichables même en production). Rôles validés contre `ROLES`, statuts contre `REQUEST_STATUSES`, transitions contre `STAFF_STATUS_TRANSITIONS` (`lib/status.ts`) avec mise à jour conditionnelle anti-concurrence ; l'assigné doit être agent ou admin ; démarches : slug, longueurs et prix bornés ; conseil juridique : catégorie fermée, longueurs, 5 demandes / 24 h. Les lectures et les contrôles d'accès sortent des fichiers `"use server"` : `lib/admin-queries.ts`, `lib/queries.ts`, `lib/authz.ts` (S4, §3, §10.2, §10.4, §10.10).
9. ✅ Transactions sur `createRequest`, `submitRequest` (revalide les champs obligatoires), statut, assignation, rôles, démarches, champs et `processPaymentSuccess` (verrou `FOR UPDATE`, e-mail après commit) (B5, B6).
10. ✅ `document_field.options` en `jsonb` (`string[]`), conversion des deux formats historiques dans la migration ; enregistrement **différentiel** des champs : identifiants conservés, champs retirés supprimés s'ils n'ont jamais servi et **archivés** sinon (colonne `archived`, index unique partiel sur la clé) (B4, B5).
11. ✅ Better Auth : vérification d'e-mail obligatoire (lien renvoyé à la connexion pour les comptes existants non vérifiés), mot de passe oublié (`/mot-de-passe-oublie`, `/reinitialiser-mot-de-passe`, sessions révoquées), 10 caractères minimum, limitation de débit **en base** (table `rateLimit`, règles serrées sur connexion, inscription, réinitialisation, 2FA), `role` déclaré `input: false`, restes v0 supprimés. Écran `/compte/securite` (QR code, codes de secours) ; **2FA obligatoire pour agents et admins**, imposée par le layout `/admin` et par `requireStaff()` (dérogation possible seulement en dev avec `STAFF_2FA_OPTIONAL=true`) (S6).
12. ✅ Journal d'audit sur statut, assignation, rôle, création/modification de démarche et de champs ; IP relevée automatiquement ; écran `/admin/journal` (admin, filtres, pagination) (S7).
13. ✅ En-têtes de sécurité dans `next.config.mjs` (CSP, HSTS, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP) ; `error.tsx`, `not-found.tsx`, `global-error.tsx` ; `/mon-entreprise` redirige au lieu de planter ; l'en-tête public affiche le menu utilisateur une fois connecté ; `window.location.assign` pour FedaPay (S8, B7, B8, B11, §10.5, §10.6).
14. ✅ ESLint (`eslint-config-next`, règle interdisant `asChild`) : 0 erreur, 12 avertissements ; Prettier configuré **mais pas appliqué** (reformatage global à faire dans un commit dédié) ; GitHub Actions (lint, typecheck, migrations à jour, build, `pnpm audit --prod --audit-level=high`) ; Dependabot (§14).
15. ✅ Migration `drizzle/0002_phase1-integrity.sql` : clés étrangères, index, `CHECK` (rôle, statuts, types de champ, montants ≥ 0), `subscription.status` par défaut `pending`, script `pnpm db:migrate`. FK et `CHECK` créées en `NOT VALID` : à valider avec `docs/sql/validate-phase1-constraints.sql` après correction des anomalies éventuelles (§4, §13).

En plus : `getSessionUser` mémoïsée avec `React.cache`, `adminGetStats` en une requête `GROUP BY`, plus de N+1 sur les démarches, assignables filtrés en SQL, pagination des demandes, utilisateurs et journal (§11). Corrigé au passage un **bug bloquant préexistant** : `/dashboard` et `/admin` renvoyaient une erreur 500 car les pages serveur passaient des composants d'icônes (fonctions) à des composants client (`DashboardShell`, `AdminNav`).

**Vérifié** sur un PostgreSQL local jetable : migrations 0000 → 0002 sur base vierge et sur des données « historiques » (options JSON et CSV, doublons, rôles et statuts invalides), seed, `admin:create`, puis dans le navigateur : inscription → e-mail de vérification → connexion refusée tant que non vérifié → lien → tableau de bord → création de demande ; admin → 2FA imposée → activation TOTP → back-office → transitions de statut → journal → éditeur de champs.
**Non vérifié** : envoi réel par Resend, téléversement Vercel Blob, paiement FedaPay, rendu en production derrière Vercel (CSP).

**Avant de déployer** : appliquer la migration (`pnpm db:migrate`) **avant** le nouveau code ; `RESEND_API_KEY` et `EMAIL_FROM` sont désormais **indispensables** en production (sans eux, personne ne peut confirmer son e-mail ni réinitialiser son mot de passe) ; chaque agent/admin devra activer la 2FA à sa prochaine connexion.

### Phase 2 — Compléter le produit ✅ réalisée le 02/12/2026
Choix retenus : paiement **à la soumission**, assistant **renommé en FAQ guidée**, abonnements de **30 jours renouvelés manuellement**.

16. ✅ **Paiement des démarches** : une démarche payante reste en brouillon jusqu'au paiement FedaPay, puis passe automatiquement en « Soumise » (`processPaymentSuccess`). Bouton « Soumettre et payer », badge de paiement côté client et back-office, reprise d'un paiement interrompu, annulation d'un paiement en attente si le prix a changé. Page de retour `/dashboard/paiement/[reference]` qui interroge FedaPay (`syncPaymentWithFedaPay`) sans attendre le webhook ; le webhook gère aussi refus et annulations.
   **Deux bugs FedaPay corrigés** : la réponse de l'API est sous la clé `"v1/transaction"` (le code lisait `data.v1.transaction`, donc aucun paiement réel ne pouvait aboutir) ; `callback_url` pointait vers le webhook au lieu de la page de retour du client.
17. ✅ Modification d'une demande en brouillon ou « Infos requises » (`/dashboard/demandes/[id]/modifier`, `updateRequest` : pièces existantes conservées, remplacées supprimées du store, pas de nouveau paiement si déjà payée). E-mail au client à chaque changement de statut, avec le message de l'agent (`lib/notifications.ts`, envoyé après le commit) (B9, B10).
18. ✅ Conseil juridique : back-office `/admin/conseils` (filtres, assignation, réponse, clôture, journalisés) et espace client `/dashboard/conseils` ; e-mail quand un juriste répond.
19. ✅ Abonnements : offres centralisées dans `lib/plans.ts` ; activation = 30 jours, renouvellement cumulatif (à partir de l'échéance en cours), changement d'offre qui arrête l'ancien abonnement, résiliation à l'échéance (et annulation de la résiliation), page `/dashboard/abonnement` avec historique. Tâche quotidienne `/api/cron/daily` : expiration, rappel 5 jours avant l'échéance, rappel des obligations 7 jours avant (envois idempotents). Droit associé au plan : accès aux modèles réservés.
20. ✅ Modèles et articles **en base**, back-office admin (`/admin/modeles`, `/admin/articles`). Articles en **Markdown** rendus par `react-markdown` sans HTML brut ni liens `javascript:` (S3 corrigé, `dangerouslySetInnerHTML` supprimé). Modèles « abonnés » : texte jamais envoyé au navigateur d'un non-abonné. Contenus codés en dur déplacés dans le seed.
21. ✅ Module « Mon entreprise » dans l'espace client (`/dashboard/entreprise`, `/mon-entreprise` y redirige) : création/modification (forme, RCCM, IFU à 13 chiffres, capital, siège), calendrier des obligations (ajout, fait/à refaire, suppression, retard calculé), rattachement facultatif d'une demande à une entreprise (propriété vérifiée).
22. ✅ « Assistant » remplacé par une FAQ guidée honnête (`/faq`, recherche, redirection permanente depuis `/assistant`).

Migration `drizzle/0003_phase2-product.sql` : colonnes de suivi (réponses, résiliation, rappels), `legal_template.fields` en `jsonb`, index ; les abonnements actifs sans échéance reçoivent **30 jours de grâce** à partir de la migration.

**Vérifié** sur PostgreSQL local jetable : migration 0003 sur données historiques et base vierge ; dans le navigateur, démarche payante → paiement simulé → soumise et payée ; « Infos requises » + e-mail → modification → re-soumission sans repaiement ; question juridique → réponse admin + e-mail ; entreprise (IFU invalide refusé) + obligation ; souscription → abonnement actif 30 jours → renouvellement à 60 jours → modèle réservé débloqué (et absent du HTML pour un anonyme) ; tâche quotidienne (rappels uniques, expiration, 401 sans secret) ; article piégé (`<script>`, `onerror`, `javascript:`) neutralisé.
**Non vérifié** : paiement FedaPay réel (sandbox avec clé) et webhook signé, envoi Resend, téléversement Blob, résiliation dans le navigateur.
**Reste à décider côté métier** : autres droits liés aux offres (consultations incluses, formalités illimitées), achat à l'unité des modèles payants, export PDF/DOCX des modèles.

### Phase 3 — Qualité continue ✅ réalisée le 03/12/2026
23. ✅ **Tests** (61 au total, tous verts) :
    - **Unitaires** (Vitest, `pnpm test`, 31 tests) : signature HMAC du webhook (rejeu, corps modifié, rotation de secret), lecture des réponses FedaPay, règles du paiement simulé, transitions de statut, rôles, propriété des blobs (préfixe, remontée de chemin, hôtes étrangers), `runAction`, masquage des secrets dans les logs.
    - **Intégration** (`pnpm test:integration`, 25 tests, vraie base PostgreSQL ; refus de tourner sur une base non locale car les tables sont vidées) : paiement d'une démarche (unicité, idempotence, montant, prix modifié, refus), abonnements (30 jours, renouvellement cumulatif), route webhook signée, tâche quotidienne, server actions (anonyme, client, 2FA du personnel, rôles, champs étrangers, pièce d'un autre client, options de liste, transitions, archivage des champs).
    - **E2E** (Playwright, `pnpm test:e2e`, 5 tests) : en-têtes de sécurité, redirections des pages protégées, FAQ, modèle réservé absent du HTML, et parcours complet démarche payante → paiement → agent « Infos requises » → journal → modification → re-soumission sans repaiement.
    - CI : job `checks` (lint, typecheck, unitaires, migrations, build, audit) puis job `integration-e2e` avec un service PostgreSQL 16.
    - **Bug FedaPay trouvé par les tests** : le webhook lisait le type d'événement dans `event`/`type`, alors que FedaPay l'envoie dans `name` ; un vrai webhook était ignoré. Corrigé.
    - **Bug UX trouvé par l'E2E** : un clic sur « Soumettre » avant l'hydratation de React déclenchait une soumission HTML native qui perdait la saisie (fréquent sur réseau lent). Les boutons d'envoi des formulaires de demande et de connexion sont désactivés jusqu'à l'hydratation (`lib/use-hydrated.ts`).
24. ✅ Performance : image d'accueil 1,4 Mo PNG → 47 Ko WebP, optimisation `next/image` réactivée (AVIF/WebP, `sizes`), favicon SVG 93 → 43 Ko (rendu identique). Les points de la Phase 1 (requêtes agrégées, N+1, pagination, `React.cache`) restent en place.
25. ✅ Plus aucune couleur codée en dur (`slate-*`, `emerald-*`, etc.) dans `app/` et `components/` ; plus de `<select>` natif ; champ fichier relié à son libellé.
26. ✅ Observabilité sans fournisseur imposé : logs JSON structurés avec masquage des secrets (`lib/logger.ts`), `instrumentation.ts` › `onRequestError` (toute erreur serveur journalisée avec son digest, celui affiché sur la page d'erreur), sonde `GET /api/health`, alertes e-mail à `ALERT_EMAIL` (`lib/alerts.ts`, anti-rafale 15 min) sur échec du webhook FedaPay (qui répond désormais 500 pour être relivré), montant incohérent, et échec des tâches cron. Brancher Sentry ou un drain de logs Vercel reste possible sans changer le code métier.

Dépendances : Vitest 4.1.12 (une version antérieure, dépendance pair de better-auth, apportait 2 vulnérabilités critiques). `pnpm audit --prod` : 1 modérée (esbuild via drizzle-kit, outil de développement).

**Reste ouvert** : application de Prettier dans un commit dédié, branchement d'un moniteur externe sur `/api/health` (configuration hors code), éventuel Sentry. *(✅ lot H : avertissements ESLint corrigés, `useHydrated()` étendu aux formulaires client restants ; les formulaires serveur — paiement simulé, désinscription — et ceux des boîtes de dialogue n'en ont pas besoin.)*

---

## 16 bis. Mise en production de la PR #15 (vérifié le 03/12/2026)

**État constaté (lecture seule)** : la production Vercel sert le commit `0d2c330` (code d'avant l'audit). La base Neon de production (projet `legaldocbj`, organisation gérée par Vercel, branche `main`) a été créée par `db:push` : **aucune table de suivi des migrations**, il lui manque 3 clés étrangères et 6 index de 0000 et toute la migration 0001 (`twoFactor`, `paymentUrl`, `legalHold`). Données : 1 admin (e-mail non vérifié, sans 2FA), 3 démarches, 13 champs, rien d'autre ; toutes conformes aux nouvelles règles. `pnpm db:migrate` seul **échouerait**.

**Procédure répétée avec succès sur une branche Neon jetable copiée de `main`** :
1. `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f docs/sql/baseline-production.sql` : complète le schéma jusqu'à 0001 et enregistre 0000/0001 comme appliquées (idempotent, refuse une seconde exécution).
2. `pnpm db:migrate` : applique 0002 et 0003.
3. `psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f docs/sql/validate-phase1-constraints.sql` : 0 anomalie, 31 contraintes validées.
Résultat : schéma identique (297 éléments) à une base construite par les quatre migrations ; le code de la PR répond sur cette base (pages, `/api/health`, cron quotidien).

**Variables Vercel absentes en production** : `NEXT_PUBLIC_APP_URL`, `FEDAPAY_ENVIRONMENT`, `FEDAPAY_WEBHOOK_SECRET`, `CRON_SECRET` (la tâche de rétention échoue chaque jour en 503 depuis sa mise en place), `RESEND_API_KEY`, `EMAIL_FROM`, `BLOB_READ_WRITE_TOKEN` (le stockage passe par OIDC/`BLOB_STORE_ID`, suffisant côté serveur, mais le téléversement client de `/api/uploads` exige ce jeton), `ALERT_EMAIL` (facultatif). `NODE_ENV=production` : le paiement simulé reste bien interdit.

**Ordre conseillé** : variables Vercel → rattrapage + migrations sur `main` → fusion de la PR (déploiement) → vérification de l'admin (e-mail vérifié, activation 2FA) → déclaration du webhook FedaPay.

**Mise à jour du 07/12/2026 — base remise à zéro, migrations regroupées** : la base de production (`main`) a été vidée (sauvegarde : branche Neon `backup/pre-migration-2026-12-07`) et les migrations 0000 à 0006 remplacées par une migration unique `drizzle/0000_init.sql`, sans contrainte `NOT VALID`. La procédure de rattrapage ci-dessus et les scripts `docs/sql/baseline-production.sql`, `validate-phase1-constraints.sql`, `validate-categories-constraints.sql` sont obsolètes et ont été supprimés. Base repeuplée par `pnpm admin:create` puis `pnpm db:seed`. Toute autre base (branches `preview/*`, bases locales) construite avec les anciennes migrations doit être recréée.

## 17. Guide de prise en main

### Prérequis
- Node.js 20 LTS ou plus récent, **pnpm** (`corepack enable`).
- Une base PostgreSQL (locale via Docker, ou Neon/Vercel Postgres).
- Un store **Vercel Blob** (jeton lecture/écriture) pour tester les pièces jointes.
- Compte **FedaPay sandbox** (facultatif : sans clé, la sandbox bascule sur le paiement simulé, en développement uniquement).

### Installation
```bash
pnpm install
```
```bash
cp .env.exemple .env
```
Renseigner au minimum `DATABASE_URL`, `BETTER_AUTH_SECRET` (`openssl rand -base64 32`), `BETTER_AUTH_URL`, `NEXT_PUBLIC_APP_URL`, `BLOB_READ_WRITE_TOKEN`, `FEDAPAY_ENVIRONMENT=sandbox`.

### Base de données
```bash
pnpm db:migrate
```
> À privilégier sur `pnpm db:push` (voir §13). Après la migration 0002, lancer `docs/sql/validate-phase1-constraints.sql`.

Données de démonstration (démarches, articles, modèles) :
```bash
pnpm db:seed
```

### Créer le premier administrateur
```bash
pnpm admin:create admin@exemple.bj "un-mot-de-passe-long" "Nom Prénom"
```
Sans argument, le script lit `ADMIN_MAIL` / `ADMIN_PASS` (et `ADMIN_NAME`) dans `.env`. Si le compte existe déjà, il est simplement promu administrateur.

### Lancer
```bash
pnpm dev
```
- Espace client : `/dashboard` · Back-office : `/admin` (rôle agent/admin) · Paiement simulé : souscrire un plan sur `/abonnements` avec `FEDAPAY_ENVIRONMENT=sandbox`, sans `FEDAPAY_SECRET_KEY`, en `pnpm dev` uniquement.

### Vérifier avant chaque PR
```bash
pnpm lint
```
```bash
pnpm typecheck
```
```bash
pnpm build
```
```bash
pnpm audit --prod
```

### Conventions à respecter
- **Toute server action** commence par un contrôle d'accès (`requireUser` / `requireStaff` / `requireAdmin`) **et** valide ses entrées.
- Les helpers serveur vont dans `lib/` (avec `import "server-only"`), jamais exportés d'un fichier `"use server"` s'ils ne sont pas des actions.
- Composants UI : Base UI → prop `render`, **jamais `asChild`**.
- Couleurs : uniquement les jetons sémantiques (`bg-card`, `text-muted-foreground`, `text-success`…), jamais `slate-*`/`emerald-*`.
- Modification du schéma : éditer `lib/db/schema.ts` → `pnpm db:generate` → relire le SQL → `drizzle-kit migrate` → commiter le SQL et le snapshot.
- Montants : entiers en **XOF** (pas de centimes), formatés via `formatPrice`.
- Interface en français ; commits en anglais au format Conventional Commits (pratique actuelle du dépôt).
- Branche de travail `dev`, PR vers `main`.

### Variables d'environnement

| Variable | Obligatoire | Usage |
|---|---|---|
| `DATABASE_URL` | Oui | Connexion Postgres (utiliser l'URL poolée en production) |
| `BETTER_AUTH_SECRET` | Oui | Signature des sessions |
| `BETTER_AUTH_URL` | Oui (prod) | URL de base de l'auth |
| `NEXT_PUBLIC_APP_URL` | Oui (prod) | URL publique, utilisée pour le callback FedaPay |
| `BLOB_READ_WRITE_TOKEN` | Oui | Vercel Blob (`BLOB_STORE_ID` est documenté mais non lu par le code) |
| `FEDAPAY_ENVIRONMENT` | Oui | `sandbox` ou `live` (lève une erreur sinon) |
| `FEDAPAY_SECRET_KEY` | Oui en `live` | API FedaPay |
| `FEDAPAY_WEBHOOK_SECRET` | Oui | Vérification de signature du webhook |
| `RESEND_API_KEY`, `EMAIL_FROM` | Non | Envoi d'e-mails (sinon simulation console) |
| `CRON_SECRET` | Oui (prod) | Protection de la route de rétention |
| `ADMIN_MAIL`, `ADMIN_PASS` | — | **Non utilisées** par le code actuellement |

---

## 18. Annexes

### A. Vulnérabilités critiques et hautes en production (`pnpm audit --prod`, 01/12/2026)

| Paquet | Gravité | Introduit par | Version corrigée |
|---|---|---|---|
| next | 5 critiques, 2 hautes | direct | ≥ 16.4.1 (≥ 16.3.8 pour la SSRF) |
| better-auth | 1 critique, 2 hautes | direct | ≥ 1.7.7 |
| proxy-addr | critique | shadcn → @modelcontextprotocol/sdk → express | supprimer shadcn des deps de prod |
| cross-spawn | critique | @vercel/blob → @vercel/oidc → execa | mettre à jour @vercel/blob |
| axios | 12 hautes | fedapay | supprimer fedapay |
| follow-redirects | 3 hautes | fedapay → axios | supprimer fedapay |
| undici | 4 hautes | @vercel/blob | mettre à jour @vercel/blob |
| fast-uri, @modelcontextprotocol/sdk, body-parser, brace-expansion, js-yaml, ip-address | hautes | shadcn (CLI) | supprimer shadcn des deps de prod |
| sharp, nanoid, postcss, source-map-js, browserslist | hautes | next | mettre à jour next |
| zod | haute | @vercel/blob | mettre à jour @vercel/blob |

Total : 142 (8 critiques, 55 hautes, 67 modérées, 12 faibles).

### B. Erreurs TypeScript (`npx tsc --noEmit`)
- 14 × `Property 'asChild' does not exist` (liste des fichiers en B2).
- 1 × `Cannot find module 'fedapay'` (`app/api/webhooks/fedapay/route.ts:6`) — `node_modules` désynchronisé ; disparaît après `pnpm install`, et définitivement si le SDK est remplacé (S1).

### C. Correspondance avec les skills utilisés
| Règle | Constat |
|---|---|
| `next-best-practices` › error-handling | Pas de `error.tsx` / `not-found.tsx` / `global-error.tsx` ; `requireUser` lève au lieu d'utiliser `redirect`/`unauthorized` (B7) |
| `next-best-practices` › directives | Helpers non-actions exportés d'un fichier `"use server"` (§3) |
| `next-best-practices` › image | `images.unoptimized` + PNG de 1,4 Mo (§11) |
| `next-best-practices` › file-conventions | Pas de `proxy.ts` (Next 16) ; acceptable car contrôles serveur présents |
| `vercel-react-best-practices` › `async-parallel` | Requêtes séquentielles dans `adminGetStats` (§11) |
| `vercel-react-best-practices` › `server-cache-react` | `getSessionUser` non mémoïsée (§11) |
| `vercel-react-best-practices` › `server-auth-actions` | ✅ Chaque action authentifie ; ❌ mais ne valide pas ses entrées (S4) |
| `vercel-react-best-practices` › `bundle-defer-third-party` | ✅ Analytics chargé en production seulement |
