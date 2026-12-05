# Plan de correction — observations du test manuel

Source : [`Observation_Lors_Du_Test_Manuel.md`](Observation_Lors_Du_Test_Manuel.md). Les numéros `#n` renvoient aux points de ce fichier (le n° 15 apparaît deux fois : **15a** catégories d'articles, **15b** texte enrichi).

Les points sont regroupés en lots livrables séparément (une PR par lot vers `main`). L'ordre tient compte des dépendances : composants réutilisables d'abord, puis schéma, puis écrans.

---

## Lot 0 — Correctifs immédiats (petits, sans schéma) — ✅ fait (2026-12-05)

| # | Diagnostic | Correction | Fichiers |
|---|---|---|---|
| 1 | **Cause confirmée.** `DropdownMenuLabel` est un `Menu.GroupLabel` de Base UI ; utilisé hors d'un `Menu.Group`, il lève `MenuGroupContext is missing`. | Entourer le libellé d'un `DropdownMenuGroup` (ou le remplacer par un simple `div`). Vérifier les autres usages (aucun aujourd'hui). Ajouter un test E2E « ouvrir le menu utilisateur ». | `components/user-menu.tsx` |
| 2 | Après `verifyTotp`, seul `router.refresh()` est appelé. | Après activation réussie : `router.push(staff ? "/admin" : "/dashboard")`. Les codes de secours sont affichés **avant** la confirmation : garder ce comportement (l'utilisateur doit les avoir notés). Passer `redirectTo` depuis la page. | `components/two-factor-settings.tsx`, `app/compte/securite/page.tsx` |
| 5 | **Cause confirmée.** `DemarchesManager` copie `initialDemarches` dans un `useState` : `router.refresh()` renvoie les nouvelles props mais l'état local n'est jamais mis à jour. | Lire directement la prop (supprimer l'état `demarches`), ou mettre à jour la liste à partir du retour de l'action. | `components/demarches-manager.tsx` |
| 18 | Filtre déclenché par un bouton « Filtrer ». | Supprimer le bouton ; `router.replace` à chaque changement d'action et sur la recherche avec un délai (debounce ~300 ms) ; remettre la page à 1. | `components/audit-filters.tsx` |
| 19 | Colonne « Cible » (`entityType #entityId`). | Supprimer la colonne. La recherche continue de porter sur l'identifiant cible (inchangé côté requête). | `app/admin/journal/page.tsx` |

---

## Lot 1 — Composants réutilisables (prérequis des lots 2 à 4) — ✅ fait (2026-12-05)

1. **`HelpTooltip`** (#8, #12) — icône `?` (`CircleHelp`, `aria-label`) qui affiche un texte au survol **et** au focus clavier / tap mobile. Base UI fournit `Tooltip` : l'ajouter via `shadcn add tooltip` (variante base-nova). Usage : `<Label>Ordre de tri <HelpTooltip>…</HelpTooltip></Label>`.
2. **`ConfirmDialog`** — boîte de confirmation générique (titre, description, contenu optionnel, bouton confirmer/annuler, état de chargement), sur `components/ui/dialog.tsx`. Utilisée par #6, #14, #16, #17.
3. **`StatusSwitch`** (#6, #14, #17) — `Switch` dans une cellule de tableau : le clic n'applique pas la valeur, il ouvre `ConfirmDialog` ; à la confirmation, appel de l'action serveur, toast, `router.refresh()`. Mise à jour optimiste annulée en cas d'erreur. Variante avec champ supplémentaire dans la confirmation (prix pour #14).
4. **`CategoryCombobox`** (#4, #11, #15a) — liste déroulante avec recherche (Base UI `Combobox`, `shadcn add combobox`) : filtrage à la frappe ; si aucun résultat, bouton **« Ajouter « xxx » »** qui appelle l'action de création, insère la catégorie et la sélectionne. Paramétrée par le domaine de catégorie.
5. **`RowActionsMenu`** (#3, #16) — bouton `⋯` (`MoreHorizontal`) ouvrant un `DropdownMenu` d'actions par ligne.

---

## Lot 2 — Catégories en base (#4, #11, #15a) — ✅ fait (2026-12-05)

> Réalisé : table `category` (`domain`, index unique `(domain, lower(name))`), migration `0004_categories`
> (reprise des catégories existantes, doublons de casse fusionnés en gardant l'orthographe la plus
> utilisée et pas tout en majuscules), FK `NOT VALID` + `docs/sql/validate-categories-constraints.sql`,
> action `createCategoryAction` (admin, idempotente), `categoryId` vérifié par domaine dans les trois
> sauvegardes, `CategoryCombobox` branché sur les trois formulaires, seed et tests d'intégration.
> **Écart au point 4 ci-dessous :** les pages publiques lisent toujours la colonne texte `category`,
> recopiée à chaque enregistrement depuis la catégorie choisie. C'est sans risque tant qu'on ne peut pas
> renommer une catégorie ; un écran de renommage imposera de passer les lectures par la jointure
> (puis de supprimer la colonne texte).

État actuel : `document_type.category`, `legal_template.category`, `resource_article.category` sont des `text` libres.

1. **Schéma** : table unique `category` (`domain`, cf. Q3) avec `name` unique par domaine, `createdAt`, `updatedAt`.
2. **Migration** (`pnpm db:generate`, relue à la main) :
   - créer la table ;
   - la remplir avec les valeurs distinctes existantes (`SELECT DISTINCT trim(category)`), en dédoublonnant la casse ;
   - ajouter `category_id` (FK `NOT VALID`, puis validation séparée) sur les trois tables, renseigné depuis le texte ;
   - conserver la colonne texte pendant une version (lecture publique, filtres), puis la supprimer dans une migration ultérieure.
3. **Actions** (`app/actions/content.ts`, `admin.ts`) : `listCategories(domain)`, `createCategory(domain, name)` — `requireAdmin()`, Zod (nom 1–100 caractères, trim), unicité insensible à la casse, `createAuditLog`. Les actions de sauvegarde de démarche / modèle / article reçoivent `categoryId` et vérifient qu'il existe dans le bon domaine.
4. **Lectures** : pages publiques (`/services`, `/modeles-juridiques`, `/ressources`) et listes admin passent par la jointure.
5. **Seed** (`lib/db/seed.ts`) mis à jour.
6. **Tests** : intégration sur la création (doublon, domaine invalide, droits agent/client refusés).

---

## Lot 3 — Back-office : démarches (#3, #6, #8, #9) — ✅ fait (2026-12-05)

- **#3** Colonne Actions : remplacer les deux boutons par `RowActionsMenu` (Modifier, Configurer les champs).
- **#4** Champ Catégorie du formulaire → `CategoryCombobox`.
- **#6** Colonne Statut → `StatusSwitch` (« Activer / Désactiver la démarche « X » ? »). Nouvelle action `adminSetDocumentTypeActive(id, active)` : `requireAdmin`, Zod, audit. *Interprétation : « statut d'une demande » = statut actif/inactif de la démarche (c'est la colonne de cette liste).*
- **#8** `HelpTooltip` sur « Ordre de tri » : « Position du champ dans le formulaire : les champs sont affichés par ordre croissant. Laissez des écarts (10, 20, 30…) pour pouvoir insérer un champ entre deux. »
- **#9** Formulaire des champs (`demarche-fields-editor.tsx`) : passer la grille de `xl:grid-cols-4` à 2 colonnes max, `gap-6`, séparer chaque champ par une carte avec en-tête (n°, libellé, bouton supprimer), espacement vertical `space-y-6`, regrouper options/aide/obligatoire dans un bloc distinct.

---

## Lot 4 — Back-office : modèles d'actes (#10, #11, #12, #13, #14) — ✅ fait (2026-12-05)

> Bilan #10 : en dehors de `article-editor.tsx` (lot 5), aucun autre formulaire du back-office n'est bridé en largeur (seules restent des limites voulues : cellules du journal, boîtes de dialogue, champ prix). Le prix est aussi obligatoire dans le formulaire du modèle quand il est payant (contrôle client + `superRefine` serveur). Focus de la nouvelle ligne : ref posé au montage plutôt qu'un `useEffect` (règle ESLint React 19).

- **#10** Supprimer `max-w-3xl` du formulaire ; disposition sur toute la largeur (grille 2 colonnes : métadonnées / champs, texte du modèle en pleine largeur). **Même problème sur** `components/article-editor.tsx` (`max-w-3xl`) → corrigé dans le lot 5. Passer en revue les autres formulaires du back-office (`company-manager`, conseils, demandes) et lister ceux qui sont concernés.
- **#11** Catégorie → `CategoryCombobox` (domaine « modèles »).
- **#12** `HelpTooltip` sur « Texte du modèle » : explique `{{clé}}` et `{{date}}`.
- **#13** Remplacer le textarea « Champs à remplir » par un tableau éditable : colonnes **Clé | Libellé | Exemple | 🗑**. Bouton **+** qui ajoute une ligne en fin de tableau et place le focus sur la cellule Clé (ref + `useEffect` sur l'ajout). Validation : clé obligatoire, format `[a-zA-Z0-9_]`, unicité ; la clé `date` est réservée. Le format envoyé à l'action (`TemplateField[]`) ne change pas.
- **#14** Liste des modèles : colonnes **État** (Publié/Brouillon) et **Accès** (Gratuit/Payant) en `StatusSwitch`. Passage à **Payant** : la confirmation contient un champ prix **obligatoire** (> 0, entier XOF). Nouvelles actions `setTemplatePublished`, `setTemplateAccess(id, isFree, price?)` — `requireAdmin`, Zod, audit.

---

## Lot 5 — Back-office : articles (#10, #15a, #15b, #16, #17) — ✅ fait (2026-12-05)

> Bilan : éditeur Tiptap v3 + `@tiptap/markdown` (`components/markdown-editor.tsx`), limité à ce que rend `components/markdown.tsx` (##/###, gras, italique, listes, citation, séparateur, liens http(s)/mailto/chemin interne) ; Markdown nettoyé par `cleanEditorMarkdown` (`lib/markdown.ts`). Les articles existants sont relus et réécrits à l'identique. Suppression = `archiveResourceArticleAction` (colonne `archivedAt`, migration 0005) : article exclu des listes, de `/ressources` et de l'édition, slug conservé. Pas encore d'écran « Archivés / Restaurer » (question ouverte ci-dessous).

- **#10** Formulaire en pleine largeur (même traitement que les modèles).
- **#15a** Catégorie → `CategoryCombobox` (domaine « articles »).
- **#15b** Éditeur de texte enrichi pour le contenu — WYSIWYG produisant du Markdown (cf. Q2).
- **#16** Colonne Actions (`RowActionsMenu`) : **Modifier** (→ `/admin/articles/[id]`) et **Supprimer** (`ConfirmDialog`, puis action `deleteResourceArticleAction` : `requireAdmin`, Zod, audit, `revalidatePath("/ressources")`). Suppression = archivage (`archivedAt`), cf. Q4.
- **#17** Colonne État → `StatusSwitch` (Publié/Brouillon), action `setArticlePublished`.

---

## Lot 6 — UUID dans les liens (#7) — ✅ fait (2026-12-05)

> Bilan : colonne `publicId` (uuid v4, `gen_random_uuid()`, unique) sur `document_type`, `request`, `request_value`, `company`, `legal_template`, `legal_advice`, `obligation`, `subscription`, `resource_article` (migration 0006, remplissage automatique des lignes existantes). Nommée en camelCase comme les autres colonnes métier. Décisions du 2026-12-05 : **anciens liens numériques → 404** (pas de redirection) ; **les actions reçoivent aussi l'UUID** (`publicIdSchema`, `lib/public-id.ts`) et résolvent l'id interne côté serveur, contrôle d'appartenance inchangé. Restent en id interne, parce qu'ils sont imbriqués dans un formulaire, revérifiés contre leur parent et jamais dans une URL : `fieldId` (champs d'une démarche) et `categoryId`. Liens des e-mails (statut, réponse, paiement) et retour FedaPay en UUID. Le journal d'audit garde l'id interne. Tests : `tests/integration/public-ids.test.ts`.

État actuel : toutes les tables métier ont un `serial` comme clé ; les URL exposent ces entiers : `/dashboard/demandes/[id]`, `/dashboard/conseils/[id]`, `/admin/demandes|conseils|demarches|modeles|articles/[id]`, `/api/documents/[id]` (les articles publics et services utilisent déjà un `slug`).

Approche retenue (Q1) :
- ajouter une colonne `public_id uuid NOT NULL DEFAULT gen_random_uuid() UNIQUE` aux tables exposées, **sans toucher aux clés primaires ni aux FK** (risque nul sur les données existantes, migrations simples) ;
- toutes les routes `[id]` et liens passent à `publicId` ; les actions serveur reçoivent le `publicId` et résolvent l'id interne côté serveur (contrôle d'appartenance inchangé) ;
- valider le paramètre de route avec `z.uuid()` → `notFound()` si invalide ;
- les anciens liens numériques (e-mails déjà envoyés) : redirection 308 vers l'URL UUID pendant une période de transition, ou 404 (à décider) ;
- le journal d'audit conserve l'id interne.

Lot le plus lourd et le plus risqué (beaucoup de fichiers, liens dans les e-mails, tests E2E) : à faire en dernier, sur une PR dédiée, avec mise à jour des tests d'intégration et E2E.

---

## Transverse

- Chaque nouvelle action : `runAction()` + `requireAdmin()` + Zod + `createAuditLog` + test d'intégration (droits refusés pour agent/client).
- Interface en français, jetons de couleur sémantiques, prop `render` (jamais `asChild`).
- Mettre à jour `docs/AUDIT.md` et `CLAUDE.md` (catégories, UUID, éditeur riche) à la fin de chaque lot.
- Avant chaque commit : `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.

## Décisions (validées le 2026-12-04)

- **Q1 — UUID (#7)** : colonne `public_id uuid` sur les tables exposées dans les URL ; clés primaires et FK internes inchangées.
- **Q2 — Texte enrichi (#15b)** : éditeur WYSIWYG qui **enregistre du Markdown** ; stockage, affichage public (`components/markdown.tsx`) et règle « jamais de HTML brut » inchangés.
- **Q3 — Catégories (#4, #11, #15a)** : une table unique `category` avec un champ `domain` (`document_type` | `legal_template` | `resource_article`), unicité `(domain, lower(name))` ; création réservée aux **admins**.
- **Q4 — Suppression d'article (#16)** : **archivage** (colonne `archivedAt`, article exclu des listes et de `/ressources`, récupérable).

## Questions encore ouvertes (non bloquantes, à trancher en cours de lot)

- ~~Anciens liens numériques (#7)~~ : tranché le 2026-12-05 → 404.
- Catégories des conseils juridiques et des obligations : restent-elles en dur ?
- Faut-il un écran pour renommer / supprimer les catégories ?
- Articles archivés : faut-il un filtre « Archivés » avec bouton « Restaurer » dans la liste ?
