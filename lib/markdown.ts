// Utilitaires purs pour le Markdown des articles (éditeur côté client, testables sans navigateur).

/** Liens acceptés dans un article : web, e-mail, ou chemin interne au site (pas `//hôte`). */
export function isAllowedLink(url: string) {
  return /^(https?:\/\/|mailto:)/i.test(url) || (url.startsWith("/") && !url.startsWith("//"))
}

/**
 * Nettoie le Markdown produit par l'éditeur : les paragraphes vides (sérialisés en `&nbsp;`)
 * sont retirés et les sauts de ligne en série ramenés à une ligne vide.
 */
export function cleanEditorMarkdown(markdown: string) {
  return markdown
    .split("\n")
    .filter((line) => line.trim() !== "&nbsp;")
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}
