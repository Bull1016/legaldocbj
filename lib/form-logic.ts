// Logique des questionnaires (étapes, blocs répétables, conditions d'affichage).
// Module PUR : aucune dépendance serveur, importé à l'identique par l'assistant client
// (components/request-wizard) et par les server actions. Ne rien y ajouter qui lise la base.

import type { FieldPhase, FieldType } from "@/lib/status"

// ---------------------------------------------------------------------------
// Conditions d'affichage (`visibleIf`)
// ---------------------------------------------------------------------------

export const CONDITION_OPERATORS = ["equals", "notEquals", "in", "filled", "gte", "lte"] as const
export type ConditionOperator = (typeof CONDITION_OPERATORS)[number]

export const CONDITION_OPERATOR_LABELS: Record<ConditionOperator, string> = {
  equals: "est égal à",
  notEquals: "est différent de",
  in: "fait partie de",
  filled: "est renseigné",
  gte: "est supérieur ou égal à",
  lte: "est inférieur ou égal à",
}

export type ConditionRule = {
  fieldKey: string
  operator: ConditionOperator
  /** Absent pour `filled` ; liste pour `in` ; nombre ou date (AAAA-MM-JJ) pour `gte` / `lte`. */
  value?: string | number | string[]
}

/** Règle simple, ou combinaison de règles (toutes / au moins une). */
export type VisibleIf = ConditionRule | { all: VisibleIf[] } | { any: VisibleIf[] }

export function isConditionRule(cond: VisibleIf): cond is ConditionRule {
  return "fieldKey" in cond
}

/** Clés de champs citées par une condition (pour vérifier l'ordre et l'existence). */
export function conditionFieldKeys(cond: VisibleIf | null | undefined): string[] {
  if (!cond) return []
  if (isConditionRule(cond)) return [cond.fieldKey]
  const list = "all" in cond ? cond.all : cond.any
  return list.flatMap(conditionFieldKeys)
}

// ---------------------------------------------------------------------------
// Définition d'un questionnaire
// ---------------------------------------------------------------------------

export type FormFieldDef = {
  id: number
  key: string
  label: string
  type: FieldType
  required: boolean
  options: string[] | null
  helpText: string | null
  placeholder: string | null
  visibleIf: VisibleIf | null
  phase: "questionnaire" | "documents"
  stepId: number | null
  groupId: number | null
  sortOrder: number
}

export type FormGroupDef = {
  id: number
  key: string
  label: string
  itemLabel: string
  minItems: number
  maxItems: number
  visibleIf: VisibleIf | null
  stepId: number | null
  sortOrder: number
}

export type FormStepDef = {
  id: number
  title: string
  description: string | null
  sortOrder: number
}

export type FormDefinition = {
  steps: FormStepDef[]
  groups: FormGroupDef[]
  fields: FormFieldDef[]
}

/**
 * Réponses : champs hors bloc par clé, et pour chaque bloc la liste de ses éléments.
 * Valeurs en texte : case à cocher "true", choix multiple JSON (`["a","b"]`),
 * fichier = URL du blob (seule sa présence compte ici).
 */
export type Answers = {
  values: Record<string, string>
  groups: Record<string, Record<string, string>[]>
}

export const EMPTY_ANSWERS: Answers = { values: {}, groups: {} }

// ---------------------------------------------------------------------------
// Mise en page : étapes ordonnées, champs et blocs ordonnés
// ---------------------------------------------------------------------------

/** Clé de l'étape virtuelle qui reçoit les champs sans étape. */
export const DEFAULT_STEP_KEY = "default"
export const DEFAULT_STEP_TITLE = "Informations"

export type LayoutItem =
  | { kind: "field"; field: FormFieldDef }
  | { kind: "group"; group: FormGroupDef; fields: FormFieldDef[] }

export type LayoutStep = {
  key: string
  step: { id: number | null; title: string; description: string | null }
  items: LayoutItem[]
}

const bySortOrder = <T extends { sortOrder: number; id: number }>(a: T, b: T) => a.sortOrder - b.sortOrder || a.id - b.id

export function stepKeyOf(stepId: number | null): string {
  return stepId === null ? DEFAULT_STEP_KEY : `s${stepId}`
}

/**
 * Ordonne le questionnaire : étapes par ordre, puis dans chaque étape champs et blocs
 * mêlés par ordre, puis les champs de chaque bloc. Un champ ou un bloc dont l'étape
 * n'existe pas tombe dans l'étape « Informations » (placée en premier) ; un champ dont
 * le bloc n'existe pas est traité comme un champ hors bloc. Les étapes vides sont omises.
 */
export function buildLayout(def: FormDefinition): LayoutStep[] {
  const stepIds = new Set(def.steps.map((s) => s.id))
  const groupIds = new Set(def.groups.map((g) => g.id))
  const stepOf = (id: number | null) => (id !== null && stepIds.has(id) ? id : null)

  const itemsByStep = new Map<number | null, { sortOrder: number; id: number; item: LayoutItem }[]>()
  const push = (stepId: number | null, entry: { sortOrder: number; id: number; item: LayoutItem }) => {
    const list = itemsByStep.get(stepId) ?? []
    list.push(entry)
    itemsByStep.set(stepId, list)
  }

  for (const group of def.groups) {
    const fields = def.fields.filter((f) => f.groupId === group.id).sort(bySortOrder)
    // Identifiants négatifs : départage stable entre champs et blocs de même ordre.
    push(stepOf(group.stepId), { sortOrder: group.sortOrder, id: -group.id, item: { kind: "group", group, fields } })
  }
  for (const field of def.fields) {
    if (field.groupId !== null && groupIds.has(field.groupId)) continue
    push(stepOf(field.stepId), { sortOrder: field.sortOrder, id: field.id, item: { kind: "field", field } })
  }

  const layout: LayoutStep[] = []
  const orphan = itemsByStep.get(null)
  if (orphan && orphan.length > 0) {
    layout.push({
      key: DEFAULT_STEP_KEY,
      step: { id: null, title: DEFAULT_STEP_TITLE, description: null },
      items: orphan.sort(bySortOrder).map((e) => e.item),
    })
  }
  for (const step of [...def.steps].sort(bySortOrder)) {
    const entries = itemsByStep.get(step.id)
    if (!entries || entries.length === 0) continue
    layout.push({
      key: stepKeyOf(step.id),
      step: { id: step.id, title: step.title, description: step.description },
      items: entries.sort(bySortOrder).map((e) => e.item),
    })
  }
  return layout
}

/** Champs dans l'ordre de présentation (les champs d'un bloc à la place du bloc). */
export function orderedFields(layout: LayoutStep[]): FormFieldDef[] {
  return layout.flatMap((s) => s.items.flatMap((i) => (i.kind === "field" ? [i.field] : i.fields)))
}

// ---------------------------------------------------------------------------
// Valeurs
// ---------------------------------------------------------------------------

export function parseMultiValue(value: string | undefined | null): string[] {
  if (!value) return []
  try {
    const parsed: unknown = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : []
  } catch {
    return []
  }
}

export function formatMultiValue(values: string[]): string {
  return JSON.stringify(values)
}

/** Une valeur compte comme renseignée (case cochée, liste non vide, texte non blanc). */
export function isFilled(type: FieldType, value: string | undefined | null): boolean {
  if (value === undefined || value === null) return false
  if (type === "checkbox") return value === "true"
  if (type === "multiselect") return parseMultiValue(value).length > 0
  return value.trim() !== ""
}

function toNumber(value: string): number | null {
  const normalized = value.replace(/\s/g, "").replace(",", ".")
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/

/** Compare deux valeurs : nombres si possible, dates AAAA-MM-JJ sinon ; null si incomparables. */
function compare(left: string, right: string | number): number | null {
  const r = typeof right === "number" ? right : toNumber(right)
  const l = toNumber(left)
  if (l !== null && r !== null) return l - r
  const rs = String(right)
  if (ISO_DATE.test(left) && ISO_DATE.test(rs)) return left < rs ? -1 : left > rs ? 1 : 0
  return null
}

type Lookup = (fieldKey: string) => { type: FieldType; value: string | undefined } | null

export function evaluateRule(rule: ConditionRule, lookup: Lookup): boolean {
  const target = lookup(rule.fieldKey)
  // Champ inconnu, masqué ou pas encore évalué : considéré comme vide.
  const type = target?.type ?? "text"
  const raw = target?.value
  const filled = isFilled(type, raw)

  if (rule.operator === "filled") return filled

  // Case à cocher : comparée à "true" / "false" (non cochée = "false").
  const value = type === "checkbox" ? (raw === "true" ? "true" : "false") : (raw ?? "")
  const multi = type === "multiselect" ? parseMultiValue(raw) : null
  const expected = rule.value

  switch (rule.operator) {
    case "equals":
      if (multi) return typeof expected === "string" && multi.includes(expected)
      return (type === "checkbox" || filled) && value === String(expected ?? "")
    case "notEquals":
      if (multi) return !(typeof expected === "string" && multi.includes(expected))
      return !((type === "checkbox" || filled) && value === String(expected ?? ""))
    case "in": {
      const list = Array.isArray(expected) ? expected : expected === undefined ? [] : [String(expected)]
      if (multi) return multi.some((v) => list.includes(v))
      return (type === "checkbox" || filled) && list.includes(value)
    }
    case "gte":
    case "lte": {
      if (!filled || expected === undefined || Array.isArray(expected)) return false
      const c = compare(value, expected)
      if (c === null) return false
      return rule.operator === "gte" ? c >= 0 : c <= 0
    }
  }
}

export function evaluateCondition(cond: VisibleIf | null | undefined, lookup: Lookup): boolean {
  if (!cond) return true
  if (isConditionRule(cond)) return evaluateRule(cond, lookup)
  if ("all" in cond) return cond.all.every((c) => evaluateCondition(c, lookup))
  return cond.any.length === 0 || cond.any.some((c) => evaluateCondition(c, lookup))
}

// ---------------------------------------------------------------------------
// Résolution : visibilité de chaque champ / bloc / étape pour des réponses données
// ---------------------------------------------------------------------------

export type ResolvedGroup = {
  group: FormGroupDef
  fields: FormFieldDef[]
  visible: boolean
  /** Nombre d'éléments saisis (longueur du tableau de réponses). */
  itemCount: number
  /** Pour chaque élément : clés des champs visibles. */
  visibleFieldKeys: Set<string>[]
}

export type ResolvedItem = { kind: "field"; field: FormFieldDef; visible: boolean } | ({ kind: "group" } & ResolvedGroup)

export type ResolvedStep = LayoutStep & { resolved: ResolvedItem[]; visible: boolean }

/**
 * Évalue les conditions dans l'ordre du questionnaire, en une passe : une condition ne
 * voit que les champs déjà évalués et visibles (un champ masqué compte comme vide, et ses
 * dépendants suivent). L'éditeur impose qu'une condition cite un champ placé avant.
 * Dans un bloc, une condition cite d'abord un champ du même élément, sinon un champ hors bloc.
 */
export function resolveForm(def: FormDefinition, answers: Answers, layout: LayoutStep[] = buildLayout(def)): ResolvedStep[] {
  const rootSeen = new Map<string, { type: FieldType; value: string | undefined; visible: boolean }>()
  const rootLookup: Lookup = (key) => {
    const entry = rootSeen.get(key)
    return entry ? { type: entry.type, value: entry.visible ? entry.value : undefined } : null
  }

  return layout.map((step) => {
    const resolved: ResolvedItem[] = step.items.map((item) => {
      if (item.kind === "field") {
        const visible = evaluateCondition(item.field.visibleIf, rootLookup)
        rootSeen.set(item.field.key, { type: item.field.type, value: answers.values[item.field.key], visible })
        return { kind: "field", field: item.field, visible }
      }

      const { group, fields } = item
      const visible = evaluateCondition(group.visibleIf, rootLookup)
      const items = visible ? (answers.groups[group.key] ?? []) : []
      const visibleFieldKeys = items.map((itemValues) => {
        const local = new Map<string, { type: FieldType; value: string | undefined; visible: boolean }>()
        const lookup: Lookup = (key) => {
          const entry = local.get(key)
          if (entry) return { type: entry.type, value: entry.visible ? entry.value : undefined }
          if (fields.some((f) => f.key === key)) return null // champ du bloc pas encore évalué
          return rootLookup(key)
        }
        const keys = new Set<string>()
        for (const field of fields) {
          const fieldVisible = evaluateCondition(field.visibleIf, lookup)
          local.set(field.key, { type: field.type, value: itemValues[field.key], visible: fieldVisible })
          if (fieldVisible) keys.add(field.key)
        }
        return keys
      })
      return { kind: "group", group, fields, visible, itemCount: items.length, visibleFieldKeys }
    })

    const visible = resolved.some((r) => r.visible)
    return { ...step, resolved, visible }
  })
}

// ---------------------------------------------------------------------------
// Phases (décision D1) : questionnaire avant paiement, pièces après
// ---------------------------------------------------------------------------

/**
 * Phase effective d'un champ : une pièce jointe est toujours demandée après le paiement
 * (le questionnaire peut se remplir sans compte, donc sans téléversement).
 */
export function effectivePhase(field: Pick<FormFieldDef, "type" | "phase">): FieldPhase {
  return field.type === "file" ? "documents" : field.phase
}

/**
 * Limite la résolution à une phase : les champs d'une autre phase sont masqués (mais leurs
 * réponses continuent d'alimenter les conditions), un bloc n'est visible que s'il contient
 * au moins un champ de la phase. Sans phase : tout le questionnaire (« Infos requises »).
 */
export function restrictToPhase(steps: ResolvedStep[], phase?: FieldPhase): ResolvedStep[] {
  if (!phase) return steps
  return steps.map((step) => {
    const resolved: ResolvedItem[] = step.resolved.map((item) => {
      if (item.kind === "field") return { ...item, visible: item.visible && effectivePhase(item.field) === phase }
      const keep = new Set(item.fields.filter((f) => effectivePhase(f) === phase).map((f) => f.key))
      return {
        ...item,
        visible: item.visible && keep.size > 0,
        visibleFieldKeys: item.visibleFieldKeys.map((keys) => new Set([...keys].filter((k) => keep.has(k)))),
      }
    })
    return { ...step, resolved, visible: resolved.some((r) => r.visible) }
  })
}

/** Étapes à présenter au client (au moins un champ ou bloc visible). */
export function visibleSteps(resolved: ResolvedStep[]): ResolvedStep[] {
  return resolved.filter((s) => s.visible)
}

/** Champ obligatoire en pratique : visible et marqué obligatoire. */
export function isEffectivelyRequired(field: FormFieldDef, visible: boolean): boolean {
  return visible && field.required
}

/** Nombre d'éléments à afficher au départ pour un bloc (au moins le minimum, au moins 1). */
export function initialItemCount(group: FormGroupDef): number {
  return Math.min(group.maxItems, Math.max(group.minItems, 1))
}

/** Peut-on ajouter / retirer un élément ? */
export function canAddItem(group: FormGroupDef, count: number): boolean {
  return count < group.maxItems
}

export function canRemoveItem(group: FormGroupDef, count: number): boolean {
  return count > group.minItems
}
