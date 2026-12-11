import { describe, expect, it } from "vitest"

import { buildTemplateFile, fillTemplate, templateFileName, toEncodable, wrapLine } from "@/lib/template-documents"

const fields = [
  { key: "nom", label: "Nom" },
  { key: "ville", label: "Ville" },
]

describe("fillTemplate", () => {
  it("remplace les marqueurs, met le libellé entre crochets si vide, et la date", () => {
    const text = "Je soussigné {{nom}}, à {{ville}}, le {{date}}."
    expect(fillTemplate(text, fields, { nom: "Awa", ville: "  " }, new Date(2026, 11, 8))).toBe(
      "Je soussigné Awa, à [Ville], le 08/12/2026."
    )
  })
})

describe("templateFileName", () => {
  it("produit un nom sans accents ni caractères spéciaux, avec la bonne extension", () => {
    expect(templateFileName("Statuts de SARL — modèle", "pdf")).toBe("Statuts_de_SARL_modele.pdf")
    expect(templateFileName("Procès-verbal d'AG", "docx")).toBe("Proces_verbal_d_AG.docx")
    expect(templateFileName("???", "pdf")).toBe("modele.pdf")
  })
})

describe("toEncodable", () => {
  it("remplace les espaces fines et les caractères non encodables", () => {
    const supported = new Set([..."Prix: 10 F?"].map((c) => c.codePointAt(0)!))
    expect(toEncodable("Prix : 10 F🙂", supported)).toBe("Prix : 10 F?")
  })
})

describe("wrapLine", () => {
  const measure = (t: string) => t.length

  it("coupe aux espaces sans dépasser la largeur", () => {
    expect(wrapLine("un deux trois quatre", 9, measure)).toEqual(["un deux", "trois", "quatre"])
  })

  it("coupe un mot trop long et garde les lignes vides", () => {
    expect(wrapLine("abcdefghij", 4, measure)).toEqual(["abcd", "efgh", "ij"])
    expect(wrapLine("   ", 4, measure)).toEqual([""])
  })
})

describe("buildTemplateFile", () => {
  const text = "ARTICLE 1\n\nLa société « Ébène & Fils » est créée à Cotonou ; capital : 1 000 000 FCFA.\n".repeat(40)

  it("génère un PDF valide de plusieurs pages", async () => {
    const blob = await buildTemplateFile("Statuts SARL", text, "pdf")
    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect(blob.type).toBe("application/pdf")
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-")
    const { PDFDocument } = await import("pdf-lib")
    expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(1)
  })

  it("génère un document Word (archive OOXML)", async () => {
    const blob = await buildTemplateFile("Statuts SARL", text, "docx")
    const bytes = new Uint8Array(await blob.arrayBuffer())
    expect(blob.type).toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document")
    expect(new TextDecoder().decode(bytes.slice(0, 2))).toBe("PK")
  })
})
