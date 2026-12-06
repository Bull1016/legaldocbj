import StarterKit from "@tiptap/starter-kit"
import { isAllowedLink } from "@/lib/markdown"

/**
 * Extensions Tiptap qui définissent le Markdown accepté par l'éditeur d'articles
 * (partagées avec les tests de lecture / réécriture, sans navigateur).
 *
 * Tout ce que le rendu public (`components/markdown.tsx`, CommonMark) affiche doit rester actif ici,
 * même sans bouton dans la barre d'outils : un nœud inconnu de l'éditeur est perdu à l'enregistrement.
 * Le code en ligne et les blocs de code restent donc activés ; seuls le barré et le souligné,
 * absents de CommonMark, sont désactivés.
 */
export const articleStarterKit = StarterKit.configure({
  heading: { levels: [2, 3] },
  strike: false,
  underline: false,
  link: {
    openOnClick: false,
    autolink: true,
    defaultProtocol: "https",
    isAllowedUri: (url) => isAllowedLink(url),
  },
})
