// Validation des réponses d'un questionnaire, construite à partir de ses champs.
// Module PUR (pas de dépendance serveur) : l'assistant client valide chaque étape avec,
// et les server actions revalident tout avec, à l'identique. Les valeurs des champs
// masqués par une condition sont ignorées (jamais enregistrées).

import { z } from "zod"
import {
  CONDITION_OPERATORS,
  buildLayout,
  formatMultiValue,
  isFilled,
  parseMultiValue,
  resolveForm,
  restrictToPhase,
  type Answers,
  type FormDefinition,
  type FormFieldDef,
  type LayoutStep,
  type VisibleIf,
} from "@/lib/form-logic"
import type { FieldPhase } from "@/lib/status"

// ---------------------------------------------------------------------------
// Conditions : schéma de `visibleIf` (saisi dans le back-office, stocké en jsonb)
// ---------------------------------------------------------------------------

const MAX_CONDITION_DEPTH = 3
const MAX_CONDITION_RULES = 10

const conditionValueSchema = z.union([
  z.string().trim().max(200),
  z.number().finite(),
  z.array(z.string().trim().min(1).max(200)).min(1).max(50),
])

const conditionRuleSchema = z
  .object({
    fieldKey: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/, "Clé de champ invalide dans une condition"),
    operator: z.enum(CONDITION_OPERATORS, { error: "Opérateur de condition inconnu" }),
    value: conditionValueSchema.optional(),
  })
  .strict()
  .superRefine((rule, ctx) => {
    if (rule.operator === "filled") return
    if (rule.value === undefined || rule.value === "") {
      ctx.addIssue({ code: "custom", message: "Une condition doit préciser une valeur" })
    } else if (rule.operator === "in" && !Array.isArray(rule.value)) {
      ctx.addIssue({ code: "custom", message: "La condition « fait partie de » attend une liste de valeurs" })
    } else if (rule.operator !== "in" && Array.isArray(rule.value)) {
      ctx.addIssue({ code: "custom", message: "Seule la condition « fait partie de » accepte une liste" })
    }
  })

export const visibleIfSchema: z.ZodType<VisibleIf> = z.lazy(() =>
  z.union([
    conditionRuleSchema,
    z.object({ all: z.array(visibleIfSchema).min(1).max(MAX_CONDITION_RULES) }).strict(),
    z.object({ any: z.array(visibleIfSchema).min(1).max(MAX_CONDITION_RULES) }).strict(),
  ])
)

function conditionDepth(cond: VisibleIf): number {
  if ("fieldKey" in cond) return 1
  const list = "all" in cond ? cond.all : cond.any
  return 1 + Math.max(0, ...list.map(conditionDepth))
}

function conditionRuleCount(cond: VisibleIf): number {
  if ("fieldKey" in cond) return 1
  const list = "all" in cond ? cond.all : cond.any
  return list.reduce((n, c) => n + conditionRuleCount(c), 0)
}

/** `visibleIf` valide et de taille raisonnable (profondeur et nombre de règles bornés). */
export const boundedVisibleIfSchema = visibleIfSchema.refine(
  (c) => conditionDepth(c) <= MAX_CONDITION_DEPTH && conditionRuleCount(c) <= MAX_CONDITION_RULES,
  `Condition trop complexe (${MAX_CONDITION_RULES} règles et ${MAX_CONDITION_DEPTH} niveaux au plus)`
)

// ---------------------------------------------------------------------------
// Normalisation et format d'une valeur selon le type du champ
// ---------------------------------------------------------------------------

export const TEXT_MAX = 500
export const TEXTAREA_MAX = 5000
export const AMOUNT_MAX = 10_000_000_000_000 // 10 000 milliards de FCFA
const NUMBER_MAX = 1_000_000_000_000

/**
 * Numéro béninois : 10 chiffres (format en vigueur depuis 2024, ex. 01 97 12 34 56),
 * précédé ou non de +229 / 00229 / 229. Renvoie la forme canonique « +229XXXXXXXXXX ».
 */
export function normalizeBeninPhone(raw: string): string | null {
  let digits = raw.trim()
  if (!/^[+\d\s().-]+$/.test(digits)) return null
  digits = digits.replace(/[\s().-]/g, "")
  if (digits.startsWith("+229")) digits = digits.slice(4)
  else if (digits.startsWith("00229")) digits = digits.slice(5)
  else if (digits.length === 13 && digits.startsWith("229")) digits = digits.slice(3)
  if (!/^\d{10}$/.test(digits)) return null
  return `+229${digits}`
}

/** Affichage : « +229 01 97 12 34 56 » (saisie brute acceptée, sinon rendue telle quelle). */
export function formatBeninPhone(value: string): string {
  const m = /^\+229(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(normalizeBeninPhone(value) ?? value)
  return m ? `+229 ${m.slice(1).join(" ")}` : value
}

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value
}

const emailSchema = z.email()

export type NormalizeResult = { ok: true; value: string | null } | { ok: false; error: string }

/**
 * Normalise une saisie : `value: null` si vide (rien à enregistrer), erreur si le format
 * ne convient pas. Les fichiers ne passent pas ici (vérifiés par les actions).
 */
export function normalizeFieldValue(field: Pick<FormFieldDef, "type" | "options">, raw: string | null | undefined): NormalizeResult {
  if (raw === null || raw === undefined) return { ok: true, value: null }
  const options = field.options ?? []

  switch (field.type) {
    case "checkbox": {
      const v = raw.trim().toLowerCase()
      if (v === "" || v === "false") return { ok: true, value: null }
      if (v === "true") return { ok: true, value: "true" }
      return { ok: false, error: "valeur de case à cocher invalide" }
    }
    case "multiselect": {
      if (raw.trim() === "") return { ok: true, value: null }
      let parsed: unknown
      try {
        parsed = JSON.parse(raw)
      } catch {
        return { ok: false, error: "sélection invalide" }
      }
      if (!Array.isArray(parsed) || !parsed.every((v) => typeof v === "string")) {
        return { ok: false, error: "sélection invalide" }
      }
      const unique = [...new Set(parsed as string[])]
      if (unique.some((v) => !options.includes(v))) return { ok: false, error: "valeur non proposée" }
      if (unique.length === 0) return { ok: true, value: null }
      // Ordre des options, pour une valeur stable.
      return { ok: true, value: formatMultiValue(options.filter((o) => unique.includes(o))) }
    }
    case "file":
      return { ok: true, value: raw.trim() || null }
  }

  const value = raw.trim()
  if (value === "") return { ok: true, value: null }

  switch (field.type) {
    case "text":
      return value.length > TEXT_MAX ? { ok: false, error: `${TEXT_MAX} caractères maximum` } : { ok: true, value }
    case "textarea":
      return value.length > TEXTAREA_MAX ? { ok: false, error: `${TEXTAREA_MAX} caractères maximum` } : { ok: true, value }
    case "email": {
      const lower = value.toLowerCase()
      return lower.length <= 254 && emailSchema.safeParse(lower).success
        ? { ok: true, value: lower }
        : { ok: false, error: "adresse e-mail invalide" }
    }
    case "phone": {
      const phone = normalizeBeninPhone(value)
      return phone ? { ok: true, value: phone } : { ok: false, error: "numéro béninois attendu (+229 suivi de 10 chiffres)" }
    }
    case "date":
      return isValidIsoDate(value) ? { ok: true, value } : { ok: false, error: "date invalide" }
    case "number": {
      const normalized = value.replace(/\s/g, "").replace(",", ".")
      const n = Number(normalized)
      if (!/^-?\d+(\.\d+)?$/.test(normalized) || !Number.isFinite(n) || Math.abs(n) > NUMBER_MAX) {
        return { ok: false, error: "nombre invalide" }
      }
      return { ok: true, value: String(n) }
    }
    case "amount": {
      const normalized = value.replace(/[\s  .]/g, "").replace(/(f?cfa|xof)$/i, "")
      if (!/^\d+$/.test(normalized)) return { ok: false, error: "montant en francs CFA entiers attendu" }
      const n = Number(normalized)
      if (n > AMOUNT_MAX) return { ok: false, error: "montant trop élevé" }
      return { ok: true, value: String(n) }
    }
    case "select":
    case "radio":
      return options.includes(value) ? { ok: true, value } : { ok: false, error: "valeur non proposée" }
  }
  return { ok: false, error: "type de champ inconnu" }
}

// ---------------------------------------------------------------------------
// Validation d'un questionnaire complet (ou d'une étape)
// ---------------------------------------------------------------------------

/** Clé d'erreur / d'emplacement d'une valeur : « cle » hors bloc, « bloc.2.cle » dans un bloc. */
export function slotKey(fieldKey: string, group?: { key: string; itemIndex: number } | null): string {
  return group ? `${group.key}.${group.itemIndex}.${fieldKey}` : fieldKey
}

/** Clé d'erreur du nombre d'éléments d'un bloc. */
export function groupErrorKey(groupKey: string): string {
  return `group:${groupKey}`
}

export type CleanValue = {
  field: FormFieldDef
  itemIndex: number | null
  /** Valeur normalisée ; URL du blob pour un fichier. */
  value: string
}

export type AnswersValidation = {
  /** Valeurs à enregistrer : champs visibles et renseignés seulement. */
  values: CleanValue[]
  /** Messages d'erreur par emplacement (voir `slotKey`, `groupErrorKey`). */
  errors: Record<string, string>
}

export type ValidateOptions = {
  /**
   * `submit` : champs obligatoires et minimum d'éléments exigés.
   * `draft` : seuls le format et le maximum d'éléments sont contrôlés.
   */
  mode: "draft" | "submit"
  /** Limiter les erreurs à une étape (clé de `buildLayout`) : validation au passage d'étape. */
  stepKey?: string
  layout?: LayoutStep[]
  /**
   * Ne valider (et ne renvoyer) que les champs d'une phase : `questionnaire` avant paiement,
   * `documents` pour les pièces. En phase `documents`, le nombre d'éléments des blocs est
   * celui du questionnaire : il n'est pas contrôlé. Absent : tout le questionnaire.
   */
  phase?: FieldPhase
}

export function validateAnswers(def: FormDefinition, answers: Answers, options: ValidateOptions): AnswersValidation {
  const layout = options.layout ?? buildLayout(def)
  const resolved = restrictToPhase(resolveForm(def, answers, layout), options.phase)
  const values: CleanValue[] = []
  const errors: Record<string, string> = {}
  const submit = options.mode === "submit"

  const check = (field: FormFieldDef, raw: string | undefined, itemIndex: number | null, key: string, report: boolean) => {
    const result = normalizeFieldValue(field, raw)
    if (!result.ok) {
      if (report) errors[key] = `${field.label} : ${result.error}`
      return
    }
    if (result.value !== null && isFilled(field.type, result.value)) {
      values.push({ field, itemIndex, value: result.value })
    } else if (submit && field.required && report) {
      errors[key] =
        field.type === "checkbox" ? `« ${field.label} » doit être coché` : `Le champ « ${field.label} » est obligatoire`
    }
  }

  for (const step of resolved) {
    const report = options.stepKey === undefined || options.stepKey === step.key
    for (const item of step.resolved) {
      if (!item.visible) continue
      if (item.kind === "field") {
        check(item.field, answers.values[item.field.key], null, item.field.key, report)
        continue
      }

      const { group } = item
      const countChecked = options.phase !== "documents"
      if (countChecked && item.itemCount > group.maxItems) {
        if (report) errors[groupErrorKey(group.key)] = `${group.label} : ${group.maxItems} au maximum`
        continue
      }
      if (countChecked && submit && item.itemCount < group.minItems && report) {
        errors[groupErrorKey(group.key)] =
          `${group.label} : au moins ${group.minItems} ${group.itemLabel.toLowerCase()}${group.minItems > 1 ? "s" : ""}`
      }
      const items = answers.groups[group.key] ?? []
      item.visibleFieldKeys.forEach((keys, itemIndex) => {
        for (const field of item.fields) {
          if (!keys.has(field.key)) continue
          const key = slotKey(field.key, { key: group.key, itemIndex })
          check(field, items[itemIndex]?.[field.key], itemIndex, key, report)
        }
      })
    }
  }

  return { values, errors }
}

/** Les réponses sont-elles valides (pour l'étape demandée, ou en entier) ? */
export function hasErrors(result: AnswersValidation): boolean {
  return Object.keys(result.errors).length > 0
}

// ---------------------------------------------------------------------------
// Schéma Zod d'une démarche
// ---------------------------------------------------------------------------

const answersShape = z.object({
  values: z.record(z.string(), z.string().max(TEXTAREA_MAX * 2)),
  groups: z.record(z.string(), z.array(z.record(z.string(), z.string().max(TEXTAREA_MAX * 2))).max(50)),
})

/**
 * Schéma Zod des réponses d'une démarche : la sortie est la liste des valeurs à
 * enregistrer (champs masqués écartés, valeurs normalisées), chaque erreur porte le
 * chemin de son emplacement.
 */
export function buildRequestSchema(def: FormDefinition, options: ValidateOptions) {
  const layout = options.layout ?? buildLayout(def)
  return answersShape.transform((answers, ctx) => {
    const result = validateAnswers(def, answers, { ...options, layout })
    for (const [path, message] of Object.entries(result.errors)) {
      ctx.addIssue({ code: "custom", path: [path], message })
    }
    return result.values
  })
}

/** Valeur lisible pour l'affichage (récapitulatif, back-office). */
export function displayFieldValue(field: Pick<FormFieldDef, "type"> | undefined, value: string | null): string {
  if (value === null || value === "") return "—"
  switch (field?.type) {
    case "checkbox":
      return value === "true" ? "Oui" : "Non"
    case "multiselect": {
      const list = parseMultiValue(value)
      return list.length > 0 ? list.join(", ") : value
    }
    case "phone":
      return formatBeninPhone(value)
    case "amount": {
      const n = Number(value)
      return Number.isFinite(n) ? `${new Intl.NumberFormat("fr-FR").format(n)} FCFA` : value
    }
    case "date": {
      const d = new Date(`${value}T00:00:00Z`)
      return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString("fr-FR", { timeZone: "UTC" })
    }
    default:
      return value
  }
}
