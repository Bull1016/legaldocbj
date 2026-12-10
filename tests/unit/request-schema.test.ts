import { describe, expect, it } from "vitest"
import { effectivePhase, type Answers, type FormDefinition, type FormFieldDef } from "@/lib/form-logic"
import {
  boundedVisibleIfSchema,
  buildRequestSchema,
  displayFieldValue,
  formatBeninPhone,
  groupErrorKey,
  normalizeBeninPhone,
  normalizeFieldValue,
  slotKey,
  validateAnswers,
} from "@/lib/request-schema"
import { answersFromStoredValues, answersToActionInput, withInitialGroupItems } from "@/lib/request-answers"
import { field } from "./questionnaire-fixtures"

const t = (type: FormFieldDef["type"], options: string[] | null = null) => ({ type, options })

describe("normalizeFieldValue", () => {
  it("téléphone béninois : 10 chiffres, préfixes acceptés, forme canonique", () => {
    expect(normalizeBeninPhone("01 97 12 34 56")).toBe("+2290197123456")
    expect(normalizeBeninPhone("+229 01.97.12.34.56")).toBe("+2290197123456")
    expect(normalizeBeninPhone("00229 0197123456")).toBe("+2290197123456")
    expect(normalizeBeninPhone("2290197123456")).toBe("+2290197123456")
    expect(normalizeBeninPhone("97 12 34 56")).toBeNull() // ancien format à 8 chiffres
    expect(normalizeBeninPhone("+33 6 12 34 56 78")).toBeNull()
    expect(normalizeBeninPhone("01 97 12 34 5a")).toBeNull()
    expect(formatBeninPhone("+2290197123456")).toBe("+229 01 97 12 34 56")
    expect(formatBeninPhone("01 97 12 34 56")).toBe("+229 01 97 12 34 56")
    expect(formatBeninPhone("12")).toBe("12")
  })

  it("e-mail en minuscules, invalide refusé", () => {
    expect(normalizeFieldValue(t("email"), " Awa@Exemple.BJ ")).toEqual({ ok: true, value: "awa@exemple.bj" })
    expect(normalizeFieldValue(t("email"), "awa@").ok).toBe(false)
  })

  it("montant : entier XOF, espaces et suffixe tolérés", () => {
    expect(normalizeFieldValue(t("amount"), "1 000 000")).toEqual({ ok: true, value: "1000000" })
    expect(normalizeFieldValue(t("amount"), "1.000.000 FCFA")).toEqual({ ok: true, value: "1000000" })
    expect(normalizeFieldValue(t("amount"), "12,5").ok).toBe(false)
    expect(normalizeFieldValue(t("amount"), "-5").ok).toBe(false)
    expect(normalizeFieldValue(t("amount"), "99999999999999999").ok).toBe(false)
  })

  it("nombre décimal, date réelle", () => {
    expect(normalizeFieldValue(t("number"), "2,50")).toEqual({ ok: true, value: "2.5" })
    expect(normalizeFieldValue(t("number"), "abc").ok).toBe(false)
    expect(normalizeFieldValue(t("date"), "2026-02-28")).toEqual({ ok: true, value: "2026-02-28" })
    expect(normalizeFieldValue(t("date"), "2026-02-30").ok).toBe(false)
    expect(normalizeFieldValue(t("date"), "28/02/2026").ok).toBe(false)
  })

  it("listes : valeur proposée seulement ; choix multiple dédoublonné et ordonné", () => {
    const opts = ["A", "B", "C"]
    expect(normalizeFieldValue(t("select", opts), "B")).toEqual({ ok: true, value: "B" })
    expect(normalizeFieldValue(t("radio", opts), "Z").ok).toBe(false)
    expect(normalizeFieldValue(t("multiselect", opts), '["C","A","C"]')).toEqual({ ok: true, value: '["A","C"]' })
    expect(normalizeFieldValue(t("multiselect", opts), '["Z"]').ok).toBe(false)
    expect(normalizeFieldValue(t("multiselect", opts), "A").ok).toBe(false)
    expect(normalizeFieldValue(t("multiselect", opts), "[]")).toEqual({ ok: true, value: null })
  })

  it("case à cocher, vide et longueur", () => {
    expect(normalizeFieldValue(t("checkbox"), "true")).toEqual({ ok: true, value: "true" })
    expect(normalizeFieldValue(t("checkbox"), "false")).toEqual({ ok: true, value: null })
    expect(normalizeFieldValue(t("checkbox"), "oui").ok).toBe(false)
    expect(normalizeFieldValue(t("text"), "   ")).toEqual({ ok: true, value: null })
    expect(normalizeFieldValue(t("text"), "x".repeat(501)).ok).toBe(false)
    expect(normalizeFieldValue(t("textarea"), "x".repeat(5000)).ok).toBe(true)
  })
})

describe("validateAnswers", () => {
  const def: FormDefinition = {
    steps: [
      { id: 1, title: "Société", description: null, sortOrder: 1 },
      { id: 2, title: "Associés", description: null, sortOrder: 2 },
    ],
    groups: [{ id: 50, key: "associes", label: "Associés", itemLabel: "Associé", minItems: 2, maxItems: 3, visibleIf: null, stepId: 2, sortOrder: 1 }],
    fields: [
      field("forme", { id: 1, type: "select", options: ["SARL", "SA"], stepId: 1, sortOrder: 1 }),
      field("ca", { id: 2, type: "amount", stepId: 1, sortOrder: 2, visibleIf: { fieldKey: "forme", operator: "equals", value: "SA" } }),
      field("nom", { id: 3, groupId: 50, sortOrder: 1 }),
      field("tel", { id: 4, type: "phone", groupId: 50, sortOrder: 2, required: false }),
      field("piece", { id: 5, type: "file", groupId: 50, sortOrder: 3, phase: "documents" }),
    ],
  }

  it("ignore les champs masqués, même mal saisis", () => {
    const res = validateAnswers(
      def,
      { values: { forme: "SARL", ca: "pas un montant" }, groups: { associes: [{ nom: "A", piece: "u1" }, { nom: "B", piece: "u2" }] } },
      { mode: "submit" }
    )
    expect(res.errors).toEqual({})
    expect(res.values.map((v) => [v.field.key, v.itemIndex, v.value])).toEqual([
      ["forme", null, "SARL"],
      ["nom", 0, "A"],
      ["piece", 0, "u1"],
      ["nom", 1, "B"],
      ["piece", 1, "u2"],
    ])
  })

  it("obligatoires et minimum d'éléments à la soumission seulement", () => {
    const answers = { values: { forme: "SA" }, groups: { associes: [{ nom: "A", tel: "123" }] } }
    const submit = validateAnswers(def, answers, { mode: "submit" })
    expect(submit.errors).toMatchObject({
      ca: "Le champ « ca » est obligatoire",
      [groupErrorKey("associes")]: "Associés : au moins 2 associés",
      [slotKey("tel", { key: "associes", itemIndex: 0 })]: expect.stringContaining("numéro béninois"),
      "associes.0.piece": "Le champ « piece » est obligatoire",
    })
    const draft = validateAnswers(def, answers, { mode: "draft" })
    // Brouillon : seul le format compte.
    expect(Object.keys(draft.errors)).toEqual(["associes.0.tel"])
  })

  it("maximum d'éléments toujours contrôlé ; erreurs limitées à une étape", () => {
    const answers = { values: {}, groups: { associes: [{}, {}, {}, {}] } }
    expect(validateAnswers(def, answers, { mode: "draft" }).errors).toEqual({ [groupErrorKey("associes")]: "Associés : 3 au maximum" })
    const stepOnly = validateAnswers(def, { values: {}, groups: { associes: [{}, {}] } }, { mode: "submit", stepKey: "s1" })
    expect(Object.keys(stepOnly.errors)).toEqual(["forme"])
  })

  it("schéma Zod : sortie nettoyée, chemins d'erreur", () => {
    const schema = buildRequestSchema(def, { mode: "submit" })
    const ok = schema.safeParse({ values: { forme: "SARL" }, groups: { associes: [{ nom: "A", piece: "u" }, { nom: "B", piece: "v" }] } })
    expect(ok.success && ok.data.length).toBe(5)
    const ko = schema.safeParse({ values: { forme: "GIE" }, groups: { associes: [] } })
    expect(ko.success).toBe(false)
    expect(ko.error?.issues.map((i) => i.path[0])).toEqual(["forme", "group:associes"])
    expect(schema.safeParse({ values: "x", groups: {} }).success).toBe(false)
  })
})

describe("conditions (schéma)", () => {
  it("accepte règles et combinaisons, refuse le reste", () => {
    expect(boundedVisibleIfSchema.safeParse({ fieldKey: "a", operator: "filled" }).success).toBe(true)
    expect(boundedVisibleIfSchema.safeParse({ any: [{ fieldKey: "a", operator: "in", value: ["x"] }] }).success).toBe(true)
    expect(boundedVisibleIfSchema.safeParse({ fieldKey: "a", operator: "equals" }).success).toBe(false)
    expect(boundedVisibleIfSchema.safeParse({ fieldKey: "a", operator: "in", value: "x" }).success).toBe(false)
    expect(boundedVisibleIfSchema.safeParse({ fieldKey: "a", operator: "equals", value: ["x"] }).success).toBe(false)
    expect(boundedVisibleIfSchema.safeParse({ fieldKey: "a b", operator: "filled" }).success).toBe(false)
    expect(boundedVisibleIfSchema.safeParse({ fieldKey: "a", operator: "matches", value: "x" }).success).toBe(false)
    expect(boundedVisibleIfSchema.safeParse({ fieldKey: "a", operator: "filled", extra: 1 }).success).toBe(false)
    const deep = { all: [{ any: [{ all: [{ fieldKey: "a", operator: "filled" }] }] }] }
    expect(boundedVisibleIfSchema.safeParse(deep).success).toBe(false)
    const many = { all: Array.from({ length: 11 }, () => ({ fieldKey: "a", operator: "filled" })) }
    expect(boundedVisibleIfSchema.safeParse(many).success).toBe(false)
  })
})

describe("conversions des réponses", () => {
  const def: FormDefinition = {
    steps: [],
    groups: [{ id: 7, key: "g", label: "G", itemLabel: "É", minItems: 2, maxItems: 3, visibleIf: null, stepId: null, sortOrder: 1 }],
    fields: [field("a", { id: 1 }), field("b", { id: 2, groupId: 7 }), field("f", { id: 3, type: "file", groupId: 7 })],
  }

  it("aller-retour valeurs enregistrées ↔ entrée des actions", () => {
    const rows = [
      { fieldId: 1, itemIndex: null, value: "x", fileUrl: null, fileName: null },
      { fieldId: 2, itemIndex: 1, value: "y", fileUrl: null, fileName: null },
      { fieldId: 3, itemIndex: 1, value: null, fileUrl: "https://blob/u", fileName: "cni.pdf" },
      { fieldId: 2, itemIndex: null, value: "mal rangé", fileUrl: null, fileName: null },
      { fieldId: 99, itemIndex: null, value: "archivé", fileUrl: null, fileName: null },
    ]
    const { answers, fileNames } = answersFromStoredValues(def, rows)
    expect(answers).toEqual({ values: { a: "x" }, groups: { g: [{}, { b: "y", f: "https://blob/u" }] } })
    expect(fileNames).toEqual({ "https://blob/u": "cni.pdf" })
    const input = answersToActionInput(def, answers, fileNames)
    expect(input.groupCounts).toEqual([{ groupId: 7, count: 2 }])
    expect(input.values).toEqual([
      { fieldId: 1, itemIndex: null, value: "x", fileUrl: null, fileName: null },
      { fieldId: 2, itemIndex: 1, value: "y", fileUrl: null, fileName: null },
      { fieldId: 3, itemIndex: 1, value: null, fileUrl: "https://blob/u", fileName: "cni.pdf" },
    ])
  })

  it("complète les blocs jusqu'au minimum", () => {
    expect(withInitialGroupItems(def, { values: {}, groups: {} }).groups.g).toEqual([{}, {}])
  })

  it("affichage lisible", () => {
    expect(displayFieldValue({ type: "checkbox" }, "true")).toBe("Oui")
    expect(displayFieldValue({ type: "multiselect" }, '["A","B"]')).toBe("A, B")
    expect(displayFieldValue({ type: "phone" }, "+2290197123456")).toBe("+229 01 97 12 34 56")
    expect(displayFieldValue({ type: "amount" }, "1000000")).toMatch(/^1\s000\s000 FCFA$/)
    expect(displayFieldValue({ type: "date" }, "2026-12-10")).toBe("10/12/2026")
    expect(displayFieldValue(undefined, null)).toBe("—")
  })
})

describe("validation par phase (questionnaire avant paiement, pièces après)", () => {
  const group = { id: 900, key: "associes", label: "Associés", itemLabel: "Associé", minItems: 2, maxItems: 5, visibleIf: null, stepId: null, sortOrder: 10 }
  const nom = field("nom", { groupId: 900, sortOrder: 1 })
  const cni = field("cni", { groupId: 900, type: "file", phase: "documents", sortOrder: 2 })
  const forme = field("forme", { type: "select", options: ["SARL", "SA"], sortOrder: 1 })
  const statuts = field("statuts_signes", {
    type: "file",
    phase: "documents",
    sortOrder: 20,
    visibleIf: { fieldKey: "forme", operator: "equals", value: "SA" },
  })
  const rib = field("rib", { phase: "documents", required: false, sortOrder: 30 })
  const def: FormDefinition = { steps: [], groups: [group], fields: [forme, nom, cni, statuts, rib] }
  const answers: Answers = {
    values: { forme: "SA", rib: "BJ066" },
    groups: { associes: [{ nom: "Awa", cni: "https://blob/a.pdf" }, { nom: "Koffi" }] },
  }

  it("questionnaire : seuls les champs du questionnaire sont exigés et renvoyés", () => {
    const res = validateAnswers(def, answers, { mode: "submit", phase: "questionnaire" })
    expect(res.errors).toEqual({})
    expect(res.values.map((v) => v.field.key).sort()).toEqual(["forme", "nom", "nom"])
  })

  it("questionnaire : le minimum d'éléments d'un bloc reste contrôlé", () => {
    const one = { ...answers, groups: { associes: [{ nom: "Awa" }] } }
    expect(Object.keys(validateAnswers(def, one, { mode: "submit", phase: "questionnaire" }).errors)).toEqual([groupErrorKey("associes")])
  })

  it("pièces : pièces obligatoires exigées par élément, conditions évaluées sur le questionnaire", () => {
    const res = validateAnswers(def, answers, { mode: "submit", phase: "documents" })
    expect(Object.keys(res.errors).sort()).toEqual(["associes.1.cni", "statuts_signes"])
    expect(res.values.map((v) => v.field.key).sort()).toEqual(["cni", "rib"])
    // Pièce conditionnelle masquée par une réponse du questionnaire : plus exigée.
    const sarl = { ...answers, values: { ...answers.values, forme: "SARL" } }
    expect(Object.keys(validateAnswers(def, sarl, { mode: "submit", phase: "documents" }).errors)).toEqual(["associes.1.cni"])
  })

  it("pièces : le nombre d'éléments n'est pas recontrôlé", () => {
    const one = { values: { forme: "SARL" }, groups: { associes: [{ nom: "Awa", cni: "https://blob/a.pdf" }] } }
    expect(validateAnswers(def, one, { mode: "submit", phase: "documents" }).errors).toEqual({})
  })

  it("une pièce jointe est toujours en phase « pièces », même mal rangée", () => {
    const misplaced = field("piece", { type: "file", phase: "questionnaire" })
    expect(effectivePhase(misplaced)).toBe("documents")
    const d: FormDefinition = { steps: [], groups: [], fields: [misplaced] }
    expect(validateAnswers(d, { values: {}, groups: {} }, { mode: "submit", phase: "questionnaire" }).errors).toEqual({})
  })
})
