import { describe, expect, it } from "vitest"
import { cleanEditorMarkdown, isAllowedLink } from "@/lib/markdown"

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
