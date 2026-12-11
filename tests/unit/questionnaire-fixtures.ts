import type { FormFieldDef } from "@/lib/form-logic"

let nextId = 1

export function nextFixtureId() {
  return nextId++
}

export function field(key: string, patch: Partial<FormFieldDef> = {}): FormFieldDef {
  return {
    id: nextFixtureId(),
    key,
    label: key,
    type: "text",
    required: true,
    options: null,
    helpText: null,
    placeholder: null,
    visibleIf: null,
    phase: "questionnaire",
    stepId: null,
    groupId: null,
    sortOrder: 0,
    ...patch,
  }
}
