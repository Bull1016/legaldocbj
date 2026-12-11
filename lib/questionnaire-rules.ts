// Règles de structure d'un questionnaire saisi dans le back-office (étapes, blocs, champs,
// conditions). Module PUR : utilisé par l'action d'enregistrement et testable sans base.

import { z } from "zod"
import {
  buildLayout,
  conditionFieldKeys,
  effectivePhase,
  isConditionRule,
  type FormDefinition,
  type FormFieldDef,
  type VisibleIf,
} from "@/lib/form-logic"
import { boundedVisibleIfSchema } from "@/lib/request-schema"
import { FIELD_PHASE_VALUES, FIELD_TYPE_VALUES, fieldTypeHasOptions, type FieldPhase, type FieldType } from "@/lib/status"

const KEY_REGEX = /^[a-zA-Z0-9_-]{1,64}$/
const refSchema = z.string().trim().min(1).max(64)
const idSchema = z.number({ error: "Identifiant invalide" }).int().positive("Identifiant invalide")
const sortOrderSchema = z.number().int().min(0).max(100_000)
const optionalText = (max: number, message: string) => z.string().trim().max(max, message).optional()

export const questionnaireStepSchema = z.object({
  /** Référence stable pendant l'édition : `s<id>` pour une étape existante, aléatoire sinon. */
  ref: refSchema,
  id: idSchema.optional(),
  title: z.string().trim().min(1, "Chaque étape doit avoir un titre").max(120, "Titre d'étape trop long"),
  description: optionalText(500, "Description d'étape trop longue"),
})

export const questionnaireGroupSchema = z.object({
  ref: refSchema,
  id: idSchema.optional(),
  stepRef: refSchema,
  key: z.string().trim().regex(KEY_REGEX, "Clé de bloc invalide (lettres, chiffres, tirets, underscores ; 64 max)"),
  label: z.string().trim().min(1, "Chaque bloc doit avoir un libellé").max(200, "Libellé de bloc trop long"),
  itemLabel: z.string().trim().min(1, "Chaque bloc doit nommer ses éléments (ex. Associé)").max(60, "Nom d'élément trop long"),
  minItems: z.number().int().min(0).max(50),
  maxItems: z.number().int().min(1).max(50),
  visibleIf: boundedVisibleIfSchema.nullish(),
  sortOrder: sortOrderSchema,
})

export const questionnaireFieldSchema = z.object({
  id: idSchema.optional(),
  stepRef: refSchema,
  /** Bloc répétable du champ ; l'étape du bloc prime alors sur `stepRef`. */
  groupRef: refSchema.nullish(),
  label: z.string().trim().min(1, "Chaque champ doit avoir un libellé").max(200, "Libellé trop long"),
  fieldKey: z
    .string()
    .trim()
    .regex(KEY_REGEX, "Clé technique invalide (lettres, chiffres, tirets, underscores ; 64 max)"),
  fieldType: z.enum(FIELD_TYPE_VALUES, { error: "Type de champ inconnu" }),
  required: z.boolean(),
  options: z.array(z.string().trim().min(1).max(100, "Option trop longue")).max(50, "50 options maximum").optional(),
  helpText: optionalText(500, "Texte d'aide trop long"),
  placeholder: optionalText(120, "Exemple de saisie trop long"),
  visibleIf: boundedVisibleIfSchema.nullish(),
  phase: z.enum(FIELD_PHASE_VALUES, { error: "Phase inconnue" }).default("questionnaire"),
  sortOrder: sortOrderSchema,
})

export const questionnaireSchema = z
  .object({
    steps: z.array(questionnaireStepSchema).max(30, "30 étapes maximum"),
    groups: z.array(questionnaireGroupSchema).max(20, "20 blocs maximum").default([]),
    fields: z.array(questionnaireFieldSchema).max(150, "150 champs maximum"),
  })
  .superRefine((input, ctx) => {
    const error = checkQuestionnaire(input)
    if (error) ctx.addIssue({ code: "custom", message: error })
  })

export type QuestionnaireInput = z.input<typeof questionnaireSchema>
type ParsedQuestionnaire = {
  steps: z.output<typeof questionnaireStepSchema>[]
  groups: z.output<typeof questionnaireGroupSchema>[]
  fields: z.output<typeof questionnaireFieldSchema>[]
}

/**
 * Questionnaire saisi → définition (identifiants provisoires) pour réutiliser
 * l'ordre de présentation de `buildLayout`.
 */
export function toDraftDefinition(input: ParsedQuestionnaire): FormDefinition {
  const stepIds = new Map(input.steps.map((s, i) => [s.ref, i + 1]))
  const groupIds = new Map(input.groups.map((g, i) => [g.ref, i + 1]))
  return {
    steps: input.steps.map((s, i) => ({ id: i + 1, title: s.title, description: s.description ?? null, sortOrder: (i + 1) * 10 })),
    groups: input.groups.map((g, i) => ({
      id: i + 1,
      key: g.key,
      label: g.label,
      itemLabel: g.itemLabel,
      minItems: g.minItems,
      maxItems: g.maxItems,
      visibleIf: g.visibleIf ?? null,
      stepId: stepIds.get(g.stepRef) ?? null,
      sortOrder: g.sortOrder,
    })),
    fields: input.fields.map((f, i) => ({
      id: i + 1,
      key: f.fieldKey,
      label: f.label,
      type: f.fieldType,
      required: f.required,
      options: fieldTypeHasOptions(f.fieldType) ? (f.options ?? []) : null,
      helpText: f.helpText || null,
      placeholder: f.placeholder || null,
      visibleIf: f.visibleIf ?? null,
      phase: f.phase,
      stepId: stepIds.get(f.stepRef) ?? null,
      groupId: f.groupRef ? (groupIds.get(f.groupRef) ?? null) : null,
      sortOrder: f.sortOrder,
    })),
  }
}

const COMPARABLE_TYPES: FieldType[] = ["number", "amount", "date"]

function checkRuleAgainstField(rule: Extract<VisibleIf, { fieldKey: string }>, target: FormFieldDef): string | null {
  const name = `« ${target.label} »`
  if (target.type === "file") return `Une condition ne peut pas porter sur la pièce jointe ${name}`
  if ((rule.operator === "gte" || rule.operator === "lte") && !COMPARABLE_TYPES.includes(target.type)) {
    return `La comparaison « supérieur / inférieur » n'est possible que sur un nombre, un montant ou une date (${name})`
  }
  if (rule.operator === "gte" || rule.operator === "lte") {
    const v = String(rule.value ?? "")
    const ok = target.type === "date" ? /^\d{4}-\d{2}-\d{2}$/.test(v) : /^-?\d+(\.\d+)?$/.test(v)
    if (!ok) return `Valeur de comparaison invalide pour ${name}`
  }
  if (target.type === "checkbox" && rule.operator !== "filled") {
    const values = Array.isArray(rule.value) ? rule.value : [String(rule.value)]
    if (!values.every((v) => v === "true" || v === "false")) return `La case ${name} se compare à « coché » ou « non coché »`
  }
  if (fieldTypeHasOptions(target.type) && (rule.operator === "equals" || rule.operator === "notEquals" || rule.operator === "in")) {
    const values = Array.isArray(rule.value) ? rule.value : [String(rule.value)]
    const options = target.options ?? []
    const unknown = values.find((v) => !options.includes(v))
    if (unknown !== undefined) return `La condition sur ${name} cite « ${unknown} », qui n'est pas une de ses options`
  }
  return null
}

function rules(cond: VisibleIf): Extract<VisibleIf, { fieldKey: string }>[] {
  if (isConditionRule(cond)) return [cond]
  return ("all" in cond ? cond.all : cond.any).flatMap(rules)
}

/**
 * Cohérence d'ensemble (renvoie le premier problème, en français) : références d'étapes
 * et de blocs, unicité des clés, options des listes, et conditions qui ne citent qu'un
 * champ existant, placé AVANT, hors pièce jointe, et — s'il est dans un bloc — seulement
 * depuis un champ du même bloc.
 */
export function checkQuestionnaire(input: ParsedQuestionnaire): string | null {
  const stepRefs = new Set<string>()
  for (const s of input.steps) {
    if (stepRefs.has(s.ref)) return "Étape en double"
    stepRefs.add(s.ref)
  }
  const ids = { step: new Set<number>(), group: new Set<number>(), field: new Set<number>() }
  for (const s of input.steps) {
    if (s.id !== undefined) {
      if (ids.step.has(s.id)) return "Étape en double"
      ids.step.add(s.id)
    }
  }

  const groupRefs = new Map<string, (typeof input.groups)[number]>()
  const groupKeys = new Set<string>()
  for (const g of input.groups) {
    if (groupRefs.has(g.ref)) return "Bloc en double"
    groupRefs.set(g.ref, g)
    if (g.id !== undefined) {
      if (ids.group.has(g.id)) return "Bloc en double"
      ids.group.add(g.id)
    }
    if (groupKeys.has(g.key)) return `La clé de bloc "${g.key}" est utilisée deux fois`
    groupKeys.add(g.key)
    if (!stepRefs.has(g.stepRef)) return `Le bloc « ${g.label} » n'est rattaché à aucune étape`
    if (g.minItems > g.maxItems) return `Bloc « ${g.label} » : le minimum dépasse le maximum`
  }

  const keys = new Set<string>()
  for (const f of input.fields) {
    if (keys.has(f.fieldKey)) return `La clé "${f.fieldKey}" est utilisée deux fois`
    keys.add(f.fieldKey)
    if (f.id !== undefined) {
      if (ids.field.has(f.id)) return "Champ en double"
      ids.field.add(f.id)
    }
    if (f.groupRef ? !groupRefs.has(f.groupRef) : !stepRefs.has(f.stepRef)) {
      return `Le champ « ${f.label} » n'est rattaché à aucune étape`
    }
    if (fieldTypeHasOptions(f.fieldType) && (!f.options || f.options.length === 0)) {
      return `La liste « ${f.label} » doit avoir au moins une option`
    }
    if (f.options && new Set(f.options).size !== f.options.length) return `La liste « ${f.label} » contient une option en double`
  }
  for (const f of input.fields) {
    if (f.fieldType === "file" && f.phase !== "documents") {
      return `La pièce jointe « ${f.label} » doit être demandée après le paiement (phase « Pièces »)`
    }
  }
  for (const g of input.groups) {
    const fields = input.fields.filter((f) => f.groupRef === g.ref)
    if (fields.length === 0) return `Le bloc « ${g.label} » ne contient aucun champ`
    // Le nombre d'éléments se choisit avant le paiement : au moins un champ du questionnaire.
    if (!fields.some((f) => f.phase === "questionnaire" && f.fieldType !== "file")) {
      return `Le bloc « ${g.label} » doit contenir au moins un champ du questionnaire (avant paiement)`
    }
  }

  // Conditions : ordre de présentation réel (étapes, puis champs et blocs, puis champs des blocs).
  const def = toDraftDefinition(input)
  const layout = buildLayout(def)
  const position = new Map<string, number>()
  const fieldByKey = new Map(def.fields.map((f) => [f.key, f]))
  let index = 0
  const nodes: { label: string; cond: VisibleIf | null; at: number; groupId: number | null; phase: FieldPhase }[] = []
  for (const step of layout) {
    for (const item of step.items) {
      if (item.kind === "field") {
        nodes.push({ label: item.field.label, cond: item.field.visibleIf, at: index, groupId: null, phase: effectivePhase(item.field) })
        position.set(item.field.key, index++)
        continue
      }
      nodes.push({ label: item.group.label, cond: item.group.visibleIf, at: index++, groupId: null, phase: "questionnaire" })
      for (const field of item.fields) {
        nodes.push({ label: field.label, cond: field.visibleIf, at: index, groupId: item.group.id, phase: effectivePhase(field) })
        position.set(field.key, index++)
      }
    }
  }

  for (const node of nodes) {
    if (!node.cond) continue
    for (const key of conditionFieldKeys(node.cond)) {
      const target = fieldByKey.get(key)
      if (!target) return `La condition de « ${node.label} » cite un champ inconnu (${key})`
      if ((position.get(key) ?? Infinity) >= node.at) {
        return `La condition de « ${node.label} » doit porter sur un champ placé avant lui`
      }
      if (target.groupId !== null && target.groupId !== node.groupId) {
        return `La condition de « ${node.label} » ne peut citer un champ de bloc que depuis le même bloc`
      }
      if (node.phase === "questionnaire" && effectivePhase(target) === "documents") {
        return `La condition de « ${node.label} » ne peut pas citer « ${target.label} », demandé seulement après le paiement`
      }
    }
    for (const rule of rules(node.cond)) {
      const problem = checkRuleAgainstField(rule, fieldByKey.get(rule.fieldKey)!)
      if (problem) return problem
    }
  }
  return null
}
