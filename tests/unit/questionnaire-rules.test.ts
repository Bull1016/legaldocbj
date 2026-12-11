import { describe, expect, it } from "vitest"
import { questionnaireSchema, type QuestionnaireInput } from "@/lib/questionnaire-rules"

type FieldIn = QuestionnaireInput["fields"][number]

const f = (fieldKey: string, patch: Partial<FieldIn> = {}): FieldIn => ({
  stepRef: "s1",
  label: fieldKey,
  fieldKey,
  fieldType: "text",
  required: true,
  sortOrder: 10,
  ...patch,
})

function base(patch: Partial<QuestionnaireInput> = {}): QuestionnaireInput {
  return {
    steps: [
      { ref: "s1", title: "Un" },
      { ref: "s2", title: "Deux" },
    ],
    groups: [{ ref: "g1", stepRef: "s2", key: "associes", label: "Associés", itemLabel: "Associé", minItems: 1, maxItems: 5, sortOrder: 10 }],
    fields: [
      f("forme", { fieldType: "select", options: ["SARL", "SA"], sortOrder: 10 }),
      f("capital", { fieldType: "amount", sortOrder: 20 }),
      f("nom", { stepRef: "s2", groupRef: "g1", sortOrder: 10 }),
      f("apport", { stepRef: "s2", groupRef: "g1", fieldType: "radio", options: ["Numéraire", "Nature"], sortOrder: 20 }),
      f("piece", { stepRef: "s2", groupRef: "g1", fieldType: "file", phase: "documents", sortOrder: 30 }),
    ],
    ...patch,
  }
}

function error(input: QuestionnaireInput) {
  const res = questionnaireSchema.safeParse(input)
  return res.success ? null : res.error.issues[0].message
}

const withField = (key: string, patch: Partial<FieldIn>) => {
  const input = base()
  input.fields = input.fields.map((x) => (x.fieldKey === key ? { ...x, ...patch } : x))
  return input
}

describe("questionnaireSchema", () => {
  it("accepte un questionnaire cohérent avec conditions valides", () => {
    const input = withField("capital", { visibleIf: { fieldKey: "forme", operator: "equals", value: "SA" } })
    input.fields.push(
      f("description", {
        stepRef: "s2",
        groupRef: "g1",
        sortOrder: 25,
        visibleIf: { all: [{ fieldKey: "apport", operator: "equals", value: "Nature" }, { fieldKey: "capital", operator: "gte", value: 1000 }] },
      })
    )
    input.groups![0].visibleIf = { fieldKey: "forme", operator: "in", value: ["SARL"] }
    expect(error(input)).toBeNull()
  })

  it("refuse une condition sur un champ placé après, inconnu, ou sur une pièce jointe", () => {
    expect(error(withField("forme", { visibleIf: { fieldKey: "capital", operator: "filled" } }))).toMatch(/placé avant/)
    expect(error(withField("capital", { visibleIf: { fieldKey: "capital", operator: "filled" } }))).toMatch(/placé avant/)
    expect(error(withField("capital", { visibleIf: { fieldKey: "inconnu", operator: "filled" } }))).toMatch(/champ inconnu/)
    expect(error(withField("apport", { visibleIf: { fieldKey: "piece", operator: "filled" } }))).toMatch(/placé avant/)
    const onFile = base()
    onFile.fields.push(f("apres", { stepRef: "s2", sortOrder: 99, visibleIf: { fieldKey: "piece", operator: "filled" } }))
    expect(error(onFile)).toMatch(/bloc que depuis le même bloc|pièce jointe/)
  })

  it("impose les phases du parcours sans compte (pièces après paiement)", () => {
    // Pièce jointe : toujours demandée après le paiement.
    expect(error(withField("piece", { phase: "questionnaire" }))).toMatch(/doit être demandée après le paiement/)
    // Un bloc doit avoir au moins un champ du questionnaire (son nombre d'éléments se choisit avant paiement).
    const docsOnly = base()
    docsOnly.fields = docsOnly.fields.map((x) => (x.groupRef ? { ...x, phase: "documents" as const } : x))
    expect(error(docsOnly)).toMatch(/au moins un champ du questionnaire/)
    // Un champ du questionnaire ne peut dépendre d'un champ demandé après le paiement.
    const input = withField("capital", { phase: "documents" })
    input.fields.push(f("x", { sortOrder: 30, visibleIf: { fieldKey: "capital", operator: "filled" } }))
    expect(error(input)).toMatch(/seulement après le paiement/)
    // L'inverse est permis : une pièce peut dépendre d'une réponse du questionnaire.
    const ok = withField("piece", { visibleIf: { fieldKey: "apport", operator: "equals", value: "Nature" } })
    expect(error(ok)).toBeNull()
  })

  it("refuse de citer un champ de bloc depuis l'extérieur du bloc", () => {
    const input = base()
    input.fields.push(f("apres", { stepRef: "s2", sortOrder: 99, visibleIf: { fieldKey: "nom", operator: "filled" } }))
    expect(error(input)).toMatch(/même bloc/)
  })

  it("contrôle opérateurs et valeurs selon le type du champ cité", () => {
    expect(error(withField("capital", { visibleIf: { fieldKey: "forme", operator: "equals", value: "GIE" } }))).toMatch(/pas une de ses options/)
    expect(error(withField("capital", { visibleIf: { fieldKey: "forme", operator: "gte", value: 3 } }))).toMatch(/nombre, un montant ou une date/)
    const input = base()
    input.fields.push(f("x", { sortOrder: 30, visibleIf: { fieldKey: "capital", operator: "gte", value: "beaucoup" } }))
    expect(error(input)).toMatch(/Valeur de comparaison invalide/)
  })

  it("refuse références cassées, doublons, listes sans option, blocs vides ou incohérents", () => {
    expect(error(withField("capital", { stepRef: "absente" }))).toMatch(/aucune étape/)
    expect(error(withField("nom", { groupRef: "absent" }))).toMatch(/aucune étape/)
    expect(error(withField("capital", { fieldKey: "forme" }))).toMatch(/utilisée deux fois/)
    expect(error(withField("forme", { options: [] }))).toMatch(/au moins une option/)
    expect(error(withField("forme", { options: ["A", "A"] }))).toMatch(/option en double/)
    const empty = base()
    empty.fields = empty.fields.filter((x) => !x.groupRef)
    expect(error(empty)).toMatch(/ne contient aucun champ/)
    const bounds = base()
    bounds.groups![0] = { ...bounds.groups![0], minItems: 6 }
    expect(error(bounds)).toMatch(/minimum dépasse le maximum/)
    const dupStep = base({ steps: [{ ref: "s1", title: "A" }, { ref: "s1", title: "B" }] })
    expect(error(dupStep)).toMatch(/Étape en double/)
    expect(error(withField("forme", { fieldType: "inconnu" as never }))).toMatch(/Type de champ inconnu/)
  })
})
