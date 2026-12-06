import { describe, expect, it } from "vitest"
import { cleanEditorMarkdown, isAllowedLink } from "@/lib/markdown"
import { Markdown, MarkdownManager } from "@tiptap/markdown"
import { articleStarterKit } from "@/lib/markdown-extensions"

describe("isAllowedLink", () => {
  it("accepte le web, l'e-mail et les chemins internes", () => {
    expect(isAllowedLink("https://apiex.bj")).toBe(true)
    expect(isAllowedLink("http://exemple.bj/page")).toBe(true)
    expect(isAllowedLink("mailto:contact@exemple.bj")).toBe(true)
    expect(isAllowedLink("/services")).toBe(true)
  })

  it("refuse les schémas dangereux et les URL relatives au protocole", () => {
    expect(isAllowedLink("javascript:alert(1)")).toBe(false)
    expect(isAllowedLink("JavaScript:alert(1)")).toBe(false)
    expect(isAllowedLink("data:text/html,x")).toBe(false)
    expect(isAllowedLink("//evil.example")).toBe(false)
    expect(isAllowedLink("exemple.bj")).toBe(false)
  })
})

describe("cleanEditorMarkdown", () => {
  it("retire les paragraphes vides et les lignes vides en trop", () => {
    const raw = "## Titre\n\n- a\n- b\n\n\n\n&nbsp;\n\nTexte **gras**\n\n"
    expect(cleanEditorMarkdown(raw)).toBe("## Titre\n\n- a\n- b\n\nTexte **gras**")
  })

  it("laisse un contenu déjà propre inchangé", () => {
    const md = "## 1. Titre\n\nParagraphe.\n\n- un ;\n- deux."
    expect(cleanEditorMarkdown(md)).toBe(md)
  })

  it("renvoie une chaîne vide pour un éditeur vide", () => {
    expect(cleanEditorMarkdown("&nbsp;\n\n&nbsp;")).toBe("")
  })
})

describe("éditeur d'articles : lecture puis réécriture du Markdown", () => {
  // Mêmes extensions que components/markdown-editor.tsx (hors Placeholder, sans effet sur le Markdown).
  const manager = new MarkdownManager({ extensions: [articleStarterKit, Markdown] })
  const roundTrip = (markdown: string) => cleanEditorMarkdown(manager.serialize(manager.parse(markdown)))

  it("conserve le code en ligne", () => {
    expect(roundTrip("Lancez `pnpm install` puis continuez.")).toBe("Lancez `pnpm install` puis continuez.")
  })

  it("conserve un bloc de code délimité et son langage", () => {
    const markdown = "Exemple :\n\n```bash\npnpm db:migrate\nexit 0\n```"
    expect(roundTrip(markdown)).toBe(markdown)
  })

  it("conserve titres, mise en forme, listes, citation et liens", () => {
    const markdown = [
      "## Titre",
      "Du **gras**, de l'*italique* et un [lien](https://example.com).",
      "- un\n- deux",
      "> citation",
    ].join("\n\n")
    expect(roundTrip(markdown)).toBe(markdown)
  })
})
