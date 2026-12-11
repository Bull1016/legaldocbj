import { describe, expect, it } from "vitest"

import {
  buildActScope,
  checkActMapping,
  listActMarkers,
  numberToFrenchWords,
  parseActTemplate,
  remainingMissing,
  renderActTemplate,
  type ActScope,
} from "@/lib/act-template"
import type { FormDefinition, FormFieldDef } from "@/lib/form-logic"
import { fillTemplate } from "@/lib/template-documents"

const s = (raw: string, text = raw) => ({ raw, text })
const DATE = new Date(Date.UTC(2026, 11, 8, 12))

describe("numberToFrenchWords", () => {
  it.each([
    [0, "zéro"],
    [1, "un"],
    [17, "dix-sept"],
    [21, "vingt et un"],
    [71, "soixante et onze"],
    [80, "quatre-vingts"],
    [81, "quatre-vingt-un"],
    [91, "quatre-vingt-onze"],
    [100, "cent"],
    [200, "deux cents"],
    [250, "deux cent cinquante"],
    [1000, "mille"],
    [80000, "quatre-vingt mille"],
    [200000, "deux cent mille"],
    [1000000, "un million"],
    [2500000, "deux millions cinq cent mille"],
    [200000000, "deux cents millions"],
    [1001001, "un million mille un"],
  ])("%i → %s", (n, words) => {
    expect(numberToFrenchWords(n)).toBe(words)
  })

  it("laisse les valeurs hors limites en chiffres", () => {
    expect(numberToFrenchWords(-1)).toBe("-1")
    expect(numberToFrenchWords(1.5)).toBe("1.5")
  })
})

describe("parseActTemplate", () => {
  it("signale les sections mal fermées, les marqueurs et filtres invalides", () => {
    expect(parseActTemplate("{{#a}} x").ok).toBe(false)
    expect(parseActTemplate("x {{/a}}").ok).toBe(false)
    expect(parseActTemplate("{{#a}}{{#b}}{{/a}}{{/b}}")).toMatchObject({ ok: false, error: expect.stringContaining("{{/b}}") })
    expect(parseActTemplate("{{nom|gras}}")).toMatchObject({ ok: false, error: expect.stringContaining("gras") })
    expect(parseActTemplate("{{@inconnu}}").ok).toBe(false)
    expect(parseActTemplate("{{#a=}}x{{/a}}").ok).toBe(false)
    expect(parseActTemplate("{{#a}}{{#b}}{{#c}}{{#d}}x{{/d}}{{/c}}{{/b}}{{/a}}")).toMatchObject({ ok: false })
  })
})

describe("renderActTemplate", () => {
  const scope: ActScope = {
    societe: s("ÉBÈNE SARL"),
    capital: s("1000000", "1 000 000 FCFA"),
    forme: s("SUARL"),
    vide: s(""),
    associes: [
      { nom: s("Awa"), apport: s("600000", "600 000 FCFA") },
      { nom: s("Koffi"), apport: s("400000", "400 000 FCFA") },
    ],
  }

  it("remplace les valeurs, filtres et marqueurs de la demande", () => {
    const out = renderActTemplate(
      "{{societe|majuscules}} au capital de {{capital|lettres}} ({{capital}}), réf. {{@reference}}, le {{@date}}.",
      scope,
      { meta: { "@reference": "LDB-1" }, date: DATE }
    )
    expect(out.text).toBe("ÉBÈNE SARL au capital de un million (1 000 000 FCFA), réf. LDB-1, le 08/12/2026.")
    expect(out.missing).toEqual([])
  })

  it("répète un bloc avec le rang de l'élément et garde l'accès au contexte englobant", () => {
    const out = renderActTemplate("{{#associes}}\n{{@numero}}. {{nom}} ({{societe}}) : {{apport}}\n{{/associes}}\nFin", scope)
    expect(out.text).toBe("1. Awa (ÉBÈNE SARL) : 600 000 FCFA\n2. Koffi (ÉBÈNE SARL) : 400 000 FCFA\nFin")
  })

  it("évalue les conditions (renseigné, vide, égalité sans casse)", () => {
    const tpl = "{{#forme=suarl}}associé unique{{/forme}}{{^forme=SUARL}}associés{{/forme}}|{{#vide}}A{{/vide}}{{^vide}}B{{/vide}}|{{^absents}}aucun{{/absents}}"
    expect(renderActTemplate(tpl, { ...scope, absents: [] }).text).toBe("associé unique|B|aucun")
    expect(renderActTemplate(tpl, { ...scope, forme: s("SARL"), vide: s("x"), absents: [{}] }).text).toBe("associés|A|")
  })

  it("compare un choix multiple à chacune de ses valeurs", () => {
    const out = renderActTemplate("{{#activites=Commerce}}oui{{/activites}}", { activites: s('["Conseil","Commerce"]') })
    expect(out.text).toBe("oui")
  })

  it("rend les valeurs vides et marqueurs inconnus entre crochets et les signale", () => {
    const out = renderActTemplate("{{vide}} {{inconnu}} {{vide}}", scope, { labels: { vide: "Objet social" } })
    expect(out.text).toBe("[Objet social] [inconnu] [Objet social]")
    expect(out.missing.map((m) => m.marker)).toEqual(["vide", "inconnu"])
    expect(remainingMissing("Objet : commerce [inconnu]", out.missing).map((m) => m.marker)).toEqual(["inconnu"])
  })

  it("ne laisse pas de ligne vide autour des balises de section seules sur leur ligne", () => {
    const out = renderActTemplate("A\n  {{#vide}}\nB\n  {{/vide}}\nC", scope)
    expect(out.text).toBe("A\nC")
  })
})

describe("fillTemplate (bibliothèque)", () => {
  it("garde le comportement d'avant et laisse les marqueurs inconnus", () => {
    expect(
      fillTemplate("{{nom}}, {{ville}}, {{autre}}, {{date}}{{#nom}} !{{/nom}}", [{ key: "nom", label: "Nom" }, { key: "ville", label: "Ville" }], { nom: "Awa", ville: " " }, DATE)
    ).toBe("Awa, [Ville], {{autre}}, 08/12/2026 !")
  })
})

function field(values: Partial<FormFieldDef> & Pick<FormFieldDef, "id" | "key" | "type">): FormFieldDef {
  return {
    label: values.key,
    required: true,
    options: null,
    helpText: null,
    placeholder: null,
    visibleIf: null,
    phase: "questionnaire",
    stepId: null,
    groupId: null,
    sortOrder: values.id,
    ...values,
  }
}

const def: FormDefinition = {
  steps: [],
  groups: [{ id: 1, key: "associes", label: "Associés", itemLabel: "Associé", minItems: 1, maxItems: 5, visibleIf: null, stepId: null, sortOrder: 1 }],
  fields: [
    field({ id: 1, key: "company_name", type: "text", label: "Dénomination" }),
    field({ id: 2, key: "capital_amount", type: "amount", label: "Capital" }),
    field({ id: 3, key: "associate_name", type: "text", label: "Nom de l'associé", groupId: 1 }),
    field({ id: 4, key: "associate_id_doc", type: "file", groupId: 1 }),
  ],
}

describe("buildActScope", () => {
  it("construit le contexte depuis les réponses, avec les alias de la correspondance", () => {
    const { scope, labels } = buildActScope(
      def,
      { values: { company_name: "ÉBÈNE", capital_amount: "1000000" }, groups: { associes: [{ associate_name: "Awa", associate_id_doc: "https://x" }] } },
      { denomination: "company_name", membres: "associes", "membres.nom": "associate_name" }
    )
    const out = renderActTemplate("{{denomination}} – {{capital_amount}} – {{#membres}}{{nom}}{{associate_id_doc}}{{/membres}}", scope, { labels })
    expect(out.text).toBe("ÉBÈNE – 1 000 000 FCFA – Awa[associate_id_doc]")
    expect(labels.denomination).toBe("Dénomination")
  })
})

describe("checkActMapping", () => {
  it("refuse une source inconnue et liste les marqueurs sans valeur", () => {
    expect(checkActMapping(def, "{{x}}", { x: "inexistant" }).errors).toHaveLength(1)
    expect(checkActMapping(def, "{{#x}}", {}).errors).toHaveLength(1)
    const check = checkActMapping(def, "{{company_name}} {{gerant}} {{#associes}}{{nom}} {{associate_name}}{{/associes}} {{@date}}", {
      "associes.nom": "associate_name",
    })
    expect(check).toEqual({ errors: [], unresolved: ["gerant"] })
  })

  it("liste les marqueurs par section", () => {
    const parsed = parseActTemplate("{{a}} {{#associes}}{{nom}}{{/associes}} {{#forme=SARL}}{{b}}{{/forme}} {{@date}}")
    if (!parsed.ok) throw new Error(parsed.error)
    expect(listActMarkers(parsed.nodes)).toEqual([
      { name: "a", section: null, kind: "value" },
      { name: "associes", section: null, kind: "section" },
      { name: "nom", section: "associes", kind: "value" },
      { name: "forme", section: null, kind: "section" },
      { name: "b", section: null, kind: "value" },
    ])
  })
})
