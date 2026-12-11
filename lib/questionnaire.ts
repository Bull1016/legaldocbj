import "server-only"

import { and, asc, eq, type SQL } from "drizzle-orm"
import { db } from "@/lib/db"
import { documentField, documentFieldGroup, documentStep } from "@/lib/db/schema"
import type { FormDefinition, FormFieldDef, FormGroupDef, FormStepDef } from "@/lib/form-logic"
import type { FieldType } from "@/lib/status"

type Executor = Pick<typeof db, "select">

export function toFieldDef(row: typeof documentField.$inferSelect): FormFieldDef {
  return {
    id: row.id,
    key: row.fieldKey,
    label: row.label,
    type: row.fieldType as FieldType,
    required: row.required,
    options: row.options ?? null,
    helpText: row.helpText,
    placeholder: row.placeholder,
    visibleIf: row.visibleIf ?? null,
    phase: row.phase === "documents" ? "documents" : "questionnaire",
    stepId: row.stepId,
    groupId: row.groupId,
    sortOrder: row.sortOrder,
  }
}

export function toGroupDef(row: typeof documentFieldGroup.$inferSelect): FormGroupDef {
  return {
    id: row.id,
    key: row.key,
    label: row.label,
    itemLabel: row.itemLabel,
    minItems: row.minItems,
    maxItems: row.maxItems,
    visibleIf: row.visibleIf ?? null,
    stepId: row.stepId,
    sortOrder: row.sortOrder,
  }
}

export function toStepDef(row: typeof documentStep.$inferSelect): FormStepDef {
  return { id: row.id, title: row.title, description: row.description, sortOrder: row.sortOrder }
}

/**
 * Questionnaire d'une démarche. `activeOnly` (formulaires) écarte étapes, blocs et champs
 * archivés ; sans (affichage d'une demande), tout est chargé pour garder les libellés.
 */
export async function loadFormDefinition(
  documentTypeId: number,
  { activeOnly = true, executor = db }: { activeOnly?: boolean; executor?: Executor } = {}
): Promise<FormDefinition> {
  const scope = (table: typeof documentStep | typeof documentFieldGroup | typeof documentField): SQL | undefined =>
    activeOnly
      ? and(eq(table.documentTypeId, documentTypeId), eq(table.archived, false))
      : eq(table.documentTypeId, documentTypeId)

  const queries = [
    () => executor.select().from(documentStep).where(scope(documentStep)).orderBy(asc(documentStep.sortOrder), asc(documentStep.id)),
    () =>
      executor
        .select()
        .from(documentFieldGroup)
        .where(scope(documentFieldGroup))
        .orderBy(asc(documentFieldGroup.sortOrder), asc(documentFieldGroup.id)),
    () => executor.select().from(documentField).where(scope(documentField)).orderBy(asc(documentField.sortOrder), asc(documentField.id)),
  ] as const
  // Une transaction n'exécute qu'une requête à la fois : en parallèle seulement sur le pool.
  const [steps, groups, fields] =
    executor === db
      ? await Promise.all([queries[0](), queries[1](), queries[2]()])
      : [await queries[0](), await queries[1](), await queries[2]()]

  return { steps: steps.map(toStepDef), groups: groups.map(toGroupDef), fields: fields.map(toFieldDef) }
}
