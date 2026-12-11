import { describe, expect, it } from "vitest"
import {
  buildLayout,
  canAddItem,
  canRemoveItem,
  conditionFieldKeys,
  DEFAULT_STEP_KEY,
  evaluateCondition,
  evaluateRule,
  initialItemCount,
  isFilled,
  orderedFields,
  parseMultiValue,
  resolveForm,
  visibleSteps,
  type Answers,
  type FormDefinition,
  type FormGroupDef,
} from "@/lib/form-logic"
import type { FieldType } from "@/lib/status"
import { field, nextFixtureId } from "./questionnaire-fixtures"

function group(key: string, patch: Partial<FormGroupDef> = {}): FormGroupDef {
  return { id: nextFixtureId(), key, label: key, itemLabel: "Élément", minItems: 1, maxItems: 5, visibleIf: null, stepId: null, sortOrder: 0, ...patch }
}

const lookupOf =
  (values: Record<string, { type: FieldType; value?: string }>) =>
  (key: string) =>
    values[key] ? { type: values[key].type, value: values[key].value } : null

describe("évaluation des règles", () => {
  it("equals / notEquals sur un texte, valeur vide comprise", () => {
    const lookup = lookupOf({ a: { type: "select", value: "SARL" }, b: { type: "text", value: "" } })
    expect(evaluateRule({ fieldKey: "a", operator: "equals", value: "SARL" }, lookup)).toBe(true)
    expect(evaluateRule({ fieldKey: "a", operator: "equals", value: "SA" }, lookup)).toBe(false)
    expect(evaluateRule({ fieldKey: "a", operator: "notEquals", value: "SA" }, lookup)).toBe(true)
    // Un champ vide n'est égal à rien, pas même à la chaîne vide.
    expect(evaluateRule({ fieldKey: "b", operator: "equals", value: "" }, lookup)).toBe(false)
    expect(evaluateRule({ fieldKey: "b", operator: "notEquals", value: "x" }, lookup)).toBe(true)
  })

  it("champ inconnu ou masqué : traité comme vide", () => {
    const lookup = lookupOf({})
    expect(evaluateRule({ fieldKey: "absent", operator: "filled" }, lookup)).toBe(false)
    expect(evaluateRule({ fieldKey: "absent", operator: "equals", value: "x" }, lookup)).toBe(false)
    expect(evaluateRule({ fieldKey: "absent", operator: "notEquals", value: "x" }, lookup)).toBe(true)
    expect(evaluateRule({ fieldKey: "absent", operator: "gte", value: 1 }, lookup)).toBe(false)
  })

  it("in : appartenance à une liste", () => {
    const lookup = lookupOf({ f: { type: "radio", value: "SAS" } })
    expect(evaluateRule({ fieldKey: "f", operator: "in", value: ["SA", "SAS"] }, lookup)).toBe(true)
    expect(evaluateRule({ fieldKey: "f", operator: "in", value: ["SARL"] }, lookup)).toBe(false)
  })

  it("filled selon le type", () => {
    expect(isFilled("text", "  ")).toBe(false)
    expect(isFilled("text", "a")).toBe(true)
    expect(isFilled("checkbox", "false")).toBe(false)
    expect(isFilled("checkbox", "true")).toBe(true)
    expect(isFilled("multiselect", "[]")).toBe(false)
    expect(isFilled("multiselect", '["a"]')).toBe(true)
    expect(isFilled("text", undefined)).toBe(false)
  })

  it("gte / lte sur nombres, montants et dates", () => {
    const lookup = lookupOf({
      n: { type: "number", value: "2,5" },
      m: { type: "amount", value: "1000000" },
      d: { type: "date", value: "2026-05-01" },
      t: { type: "text", value: "abc" },
    })
    expect(evaluateRule({ fieldKey: "n", operator: "gte", value: 2 }, lookup)).toBe(true)
    expect(evaluateRule({ fieldKey: "n", operator: "lte", value: "2" }, lookup)).toBe(false)
    expect(evaluateRule({ fieldKey: "m", operator: "gte", value: 1_000_000 }, lookup)).toBe(true)
    expect(evaluateRule({ fieldKey: "m", operator: "lte", value: 999_999 }, lookup)).toBe(false)
    expect(evaluateRule({ fieldKey: "d", operator: "gte", value: "2026-01-01" }, lookup)).toBe(true)
    expect(evaluateRule({ fieldKey: "d", operator: "lte", value: "2026-04-30" }, lookup)).toBe(false)
    expect(evaluateRule({ fieldKey: "t", operator: "gte", value: 1 }, lookup)).toBe(false)
  })

  it("case à cocher : non cochée vaut « false »", () => {
    const unchecked = lookupOf({ c: { type: "checkbox" } })
    const checked = lookupOf({ c: { type: "checkbox", value: "true" } })
    expect(evaluateRule({ fieldKey: "c", operator: "equals", value: "false" }, unchecked)).toBe(true)
    expect(evaluateRule({ fieldKey: "c", operator: "equals", value: "true" }, unchecked)).toBe(false)
    expect(evaluateRule({ fieldKey: "c", operator: "equals", value: "true" }, checked)).toBe(true)
  })

  it("choix multiple : equals = contient, in = intersection", () => {
    const lookup = lookupOf({ m: { type: "multiselect", value: '["Bureau","Entrepôt"]' } })
    expect(evaluateRule({ fieldKey: "m", operator: "equals", value: "Bureau" }, lookup)).toBe(true)
    expect(evaluateRule({ fieldKey: "m", operator: "notEquals", value: "Bureau" }, lookup)).toBe(false)
    expect(evaluateRule({ fieldKey: "m", operator: "in", value: ["Usine", "Entrepôt"] }, lookup)).toBe(true)
    expect(evaluateRule({ fieldKey: "m", operator: "in", value: ["Usine"] }, lookup)).toBe(false)
  })

  it("combinaisons all / any, imbriquées", () => {
    const lookup = lookupOf({ a: { type: "text", value: "x" }, b: { type: "text", value: "y" } })
    const a = { fieldKey: "a", operator: "equals" as const, value: "x" }
    const notB = { fieldKey: "b", operator: "equals" as const, value: "z" }
    expect(evaluateCondition({ all: [a, notB] }, lookup)).toBe(false)
    expect(evaluateCondition({ any: [a, notB] }, lookup)).toBe(true)
    expect(evaluateCondition({ all: [a, { any: [notB, { fieldKey: "b", operator: "filled" }] }] }, lookup)).toBe(true)
    expect(evaluateCondition(null, lookup)).toBe(true)
    expect(conditionFieldKeys({ all: [a, { any: [notB] }] })).toEqual(["a", "b"])
  })

  it("valeur de choix multiple illisible : liste vide", () => {
    expect(parseMultiValue("pas du json")).toEqual([])
    expect(parseMultiValue('{"a":1}')).toEqual([])
    expect(parseMultiValue('["a",2]')).toEqual(["a"])
  })
})

describe("buildLayout", () => {
  it("ordonne étapes, champs et blocs ; étape « Informations » pour les champs orphelins", () => {
    const def: FormDefinition = {
      steps: [
        { id: 20, title: "Deux", description: null, sortOrder: 20 },
        { id: 10, title: "Un", description: null, sortOrder: 10 },
        { id: 30, title: "Vide", description: null, sortOrder: 30 },
      ],
      groups: [group("g", { id: 500, stepId: 20, sortOrder: 15 })],
      fields: [
        field("b", { stepId: 10, sortOrder: 20 }),
        field("a", { stepId: 10, sortOrder: 10 }),
        field("c", { stepId: 20, sortOrder: 10 }),
        field("d", { stepId: 20, sortOrder: 20 }),
        field("g2", { groupId: 500, sortOrder: 2, stepId: 999 }),
        field("g1", { groupId: 500, sortOrder: 1 }),
        field("orphelin", { stepId: 404 }),
        field("sans_bloc", { groupId: 404, stepId: 10, sortOrder: 30 }),
      ],
    }
    const layout = buildLayout(def)
    expect(layout.map((s) => s.step.title)).toEqual(["Informations", "Un", "Deux"])
    expect(layout[0].key).toBe(DEFAULT_STEP_KEY)
    expect(orderedFields(layout).map((f) => f.key)).toEqual(["orphelin", "a", "b", "sans_bloc", "c", "g1", "g2", "d"])
  })
})

describe("resolveForm", () => {
  const legalForm = field("forme", { type: "select", options: ["SARL", "SA"], stepId: 1, sortOrder: 1 })
  const capital = field("capital", { type: "amount", stepId: 1, sortOrder: 2, visibleIf: { fieldKey: "forme", operator: "equals", value: "SA" } })
  // Dépend d'un champ lui-même masqué : masqué en cascade.
  const auditor = field("commissaire", { stepId: 2, sortOrder: 1, visibleIf: { fieldKey: "capital", operator: "gte", value: 10_000_000 } })
  const associates = group("associes", { id: 900, stepId: 2, sortOrder: 2, visibleIf: { fieldKey: "forme", operator: "equals", value: "SARL" } })
  const kind = field("type_apport", { type: "radio", options: ["Numéraire", "Nature"], groupId: 900, sortOrder: 1 })
  const description = field("description", { groupId: 900, sortOrder: 2, visibleIf: { fieldKey: "type_apport", operator: "equals", value: "Nature" } })
  const def: FormDefinition = {
    steps: [
      { id: 1, title: "Société", description: null, sortOrder: 1 },
      { id: 2, title: "Associés", description: null, sortOrder: 2 },
    ],
    groups: [associates],
    fields: [legalForm, capital, auditor, kind, description],
  }

  it("masque en cascade et par élément de bloc", () => {
    const answers: Answers = {
      values: { forme: "SARL", capital: "50000000" },
      groups: { associes: [{ type_apport: "Nature" }, { type_apport: "Numéraire" }] },
    }
    const [societe, assoc] = resolveForm(def, answers)
    expect(societe.resolved.map((r) => r.visible)).toEqual([true, false])
    const [auditorItem, groupItem] = assoc.resolved
    // Le capital (50 M) est saisi mais masqué : il ne déclenche pas le commissaire.
    expect(auditorItem.visible).toBe(false)
    expect(groupItem.kind === "group" && groupItem.itemCount).toBe(2)
    if (groupItem.kind !== "group") throw new Error("bloc attendu")
    expect(groupItem.visible).toBe(true)
    expect([...groupItem.visibleFieldKeys[0]]).toEqual(["type_apport", "description"])
    expect([...groupItem.visibleFieldKeys[1]]).toEqual(["type_apport"])
  })

  it("une étape sans élément visible n'est pas présentée", () => {
    const answers: Answers = { values: { forme: "SA", capital: "100" }, groups: { associes: [{}] } }
    const steps = visibleSteps(resolveForm(def, answers))
    expect(steps.map((s) => s.step.title)).toEqual(["Société"])
    const shown = resolveForm(def, { values: { forme: "SA", capital: "20000000" }, groups: {} })
    expect(visibleSteps(shown).map((s) => s.step.title)).toEqual(["Société", "Associés"])
  })

  it("un bloc masqué ne compte aucun élément", () => {
    const [, assoc] = resolveForm(def, { values: { forme: "SA" }, groups: { associes: [{}, {}] } })
    const g = assoc.resolved[1]
    expect(g.kind === "group" && g.itemCount).toBe(0)
  })
})

describe("éléments d'un bloc", () => {
  it("nombre initial, ajout et retrait bornés", () => {
    expect(initialItemCount(group("a", { minItems: 0, maxItems: 5 }))).toBe(1)
    expect(initialItemCount(group("a", { minItems: 2, maxItems: 5 }))).toBe(2)
    const g = group("a", { minItems: 1, maxItems: 2 })
    expect(canAddItem(g, 1)).toBe(true)
    expect(canAddItem(g, 2)).toBe(false)
    expect(canRemoveItem(g, 1)).toBe(false)
    expect(canRemoveItem(g, 2)).toBe(true)
  })
})
