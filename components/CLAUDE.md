# components — UI (shadcn variante Base UI, Tailwind v4)

Chargé quand on touche aux composants. `components/ui` = composants shadcn **Base UI** (`style: base-nova`) ; le reste = composants métier.

## Règles

- Composants Base UI : utiliser la prop **`render`**, **jamais `asChild`** (Radix, bloqué par ESLint).
  Lien en forme de bouton : **`<Link href="/x" className={buttonVariants({ variant, size })}>`**, jamais `<Button nativeButton={false} render={<Link />}>` (Base UI lui donne le rôle `button` : annoncé comme bouton, introuvable par `getByRole("link")`).
- Ne jamais passer un composant (fonction, ex. icône lucide) d'un Server Component à un Client Component : passer l'élément rendu (`icon: <Users className="h-4 w-4" />`).
- `Select` : passer `items` (valeur → libellé) pour que `SelectValue` affiche le libellé.
- Utiliser les composants de `components/ui` (ex. `Select`) plutôt que des éléments natifs restylés.
- Couleurs : uniquement les jetons sémantiques de `app/globals.css` (`bg-card`, `text-muted-foreground`, `text-success`, `bg-warning/15`…). Pas de `slate-*` / `emerald-*` codés en dur (casse le mode sombre).
- Icônes `lucide-react` avec `aria-hidden="true"` quand elles sont décoratives.
- Interface entièrement **en français**.
- Boutons d'envoi des formulaires client : désactivés tant que `useHydrated()` (`lib/use-hydrated.ts`) est faux, sinon soumission HTML native et saisie perdue.
- Appeler les server actions et lire leur résultat `{ ok, data } | { ok: false, error }`.
- Dates affichées : `formatDate` / `formatDateTime` / `formatTime` de `lib/format.ts` (heure de Porto-Novo), jamais `toLocaleDateString` sans fuseau. Exception : dates « jour seul » stockées à minuit UTC (échéances, consentements) → `timeZone: "UTC"`.
- Confirmation d'une action destructive : `ConfirmDialog` (contrôlé, `onConfirm` asynchrone) ou `useConfirm()` (impératif, même fichier), jamais `window.confirm`. Libellé de bouton précis (« Supprimer le brouillon »).
- Transitions : lister les propriétés (`transition-[border-color,box-shadow]`, `transition-colors`), jamais `transition-all` dans un composant métier. Focus : `focus-visible:`, pas `focus:`.
- Chaque page a un seul `<main id="contenu">` (cible du lien d'évitement du layout racine). Une page publique reste un Server Component ; seule la partie interactive est un composant client.
- Articles : Markdown uniquement, jamais de HTML brut. Rendu `markdown.tsx`, saisie WYSIWYG `markdown-editor.tsx` (produit du Markdown).

## Composants métier notables

- `request-wizard/` : assistant de demande en étapes (création, brouillon, « Infos requises », aperçu admin avec `preview`, dépôt des pièces avec `mode="documents"`, prop `phase`). Validation via `lib/request-schema.ts`, jamais de règle propre. `guest-request-flow.tsx` : parcours sans compte (état dans `localStorage`, lu seulement après hydratation ; connexion / inscription dans le parcours via `submitOverride`).
- Lot D : `request-wizard/offer-picker.tsx` (écran « Formule », premier écran de l'assistant s'il y a un choix ; prop `pricing` de l'assistant), `pricing-breakdown.tsx` (détail honoraires / options / frais légaux), `offers-editor.tsx` (back-office « Formules et tarifs »). Calculs via `lib/pricing.ts`, jamais dans le composant.
- Lot E1 : `act-templates-editor.tsx` (back-office « Modèles d'actes » d'une démarche : correspondance marqueur → champ, marqueurs à compléter), `request-acts-admin.tsx` (bloc « Actes à générer » d'une demande : génération, relecture, publication). Rendu et contrôles via `lib/act-template.ts`.
- Lot F : `service-content-editor.tsx` (back-office « Page de la démarche » : promesse, inclus, étapes, FAQ, SEO avec aperçu), `trust-content-editor.tsx` (« Témoignages & équipe »), `json-ld.tsx` (données structurées échappées), `service-card.tsx` (affiche promesse et délai).
- `questionnaire-editor/` : éditeur admin des étapes, blocs, champs et conditions (`ConditionEditor`), avec aperçu client.
- `request-answers-view.tsx` : réponses d'une demande par étape, blocs en tableau (client et back-office).

## Pièges

- `shadcn` est en devDependencies (CLI) mais `app/globals.css` importe `shadcn/tailwind.css` : ne pas le retirer.
