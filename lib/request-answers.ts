// Conversions entre les valeurs enregistrées (request_value), l'état de l'assistant
// (Answers) et l'entrée des server actions. Module PUR, partagé pages / assistant.

import { initialItemCount, type Answers, type FormDefinition } from "@/lib/form-logic"

export type StoredValue = {
  fieldId: number
  itemIndex: number | null
  value: string | null
  fileUrl: string | null
  fileName: string | null
}

export type ActionAnswersInput = {
  values: { fieldId: number; itemIndex: number | null; value: string | null; fileUrl: string | null; fileName: string | null }[]
  groupCounts: { groupId: number; count: number }[]
}

/**
 * Réponses enregistrées → état de l'assistant. Les valeurs de champs absents du
 * questionnaire actif (archivés) ou rangées au mauvais endroit sont ignorées.
 * `fileNames` : nom d'origine de chaque pièce, par URL.
 */
export function answersFromStoredValues(def: FormDefinition, rows: StoredValue[]) {
  const fields = new Map(def.fields.map((f) => [f.id, f]))
  const groups = new Map(def.groups.map((g) => [g.id, g]))
  const answers: Answers = { values: {}, groups: {} }
  const fileNames: Record<string, string | null> = {}

  for (const row of rows) {
    const field = fields.get(row.fieldId)
    if (!field) continue
    const raw = field.type === "file" ? row.fileUrl : row.value
    if (!raw) continue
    if (row.fileUrl) fileNames[row.fileUrl] = row.fileName
    const group = field.groupId !== null ? groups.get(field.groupId) : undefined
    if (!group) {
      if (row.itemIndex === null) answers.values[field.key] = raw
      continue
    }
    if (row.itemIndex === null || row.itemIndex >= group.maxItems) continue
    const items = (answers.groups[group.key] ??= [])
    while (items.length <= row.itemIndex) items.push({})
    items[row.itemIndex][field.key] = raw
  }
  return { answers, fileNames }
}

/** Complète chaque bloc jusqu'à son nombre d'éléments de départ (minimum, au moins 1). */
export function withInitialGroupItems(def: FormDefinition, answers: Answers): Answers {
  const groups = { ...answers.groups }
  for (const group of def.groups) {
    const items = [...(groups[group.key] ?? [])]
    while (items.length < initialItemCount(group)) items.push({})
    groups[group.key] = items
  }
  return { values: { ...answers.values }, groups }
}

/** État de l'assistant → entrée des actions (`createRequest`, `updateRequest`, `saveDraftStepAction`). */
export function answersToActionInput(
  def: FormDefinition,
  answers: Answers,
  fileNames: Record<string, string | null> = {}
): ActionAnswersInput {
  const groups = new Map(def.groups.map((g) => [g.id, g]))
  const values: ActionAnswersInput["values"] = []
  const push = (fieldId: number, type: string, itemIndex: number | null, raw: string | undefined) => {
    if (raw === undefined || raw === "") return
    if (type === "file") values.push({ fieldId, itemIndex, value: null, fileUrl: raw, fileName: fileNames[raw] ?? null })
    else values.push({ fieldId, itemIndex, value: raw, fileUrl: null, fileName: null })
  }

  for (const field of def.fields) {
    const group = field.groupId !== null ? groups.get(field.groupId) : undefined
    if (!group) {
      push(field.id, field.type, null, answers.values[field.key])
      continue
    }
    ;(answers.groups[group.key] ?? []).forEach((item, index) => push(field.id, field.type, index, item[field.key]))
  }

  const groupCounts = def.groups.map((g) => ({ groupId: g.id, count: Math.min(answers.groups[g.key]?.length ?? 0, g.maxItems) }))
  return { values, groupCounts }
}
