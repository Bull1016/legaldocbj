import "server-only"

import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { requestValue } from "@/lib/db/schema"
import type { FormDefinition } from "@/lib/form-logic"
import { loadFormDefinition } from "@/lib/questionnaire"
import { answersFromStoredValues } from "@/lib/request-answers"
import { hasErrors, validateAnswers } from "@/lib/request-schema"
import type { RequestStatus } from "@/lib/status"

type Executor = Pick<typeof db, "select">

/**
 * Pièces obligatoires (phase `documents`, décision D1) encore manquantes pour une demande,
 * d'après le questionnaire actif et les réponses enregistrées (conditions comprises).
 */
export async function hasMissingRequiredDocuments(
  executor: Executor,
  requestId: number,
  documentTypeId: number,
  definition?: FormDefinition
): Promise<boolean> {
  const def = definition ?? (await loadFormDefinition(documentTypeId, { executor }))
  if (!def.fields.some((f) => f.required)) return false
  const rows = await executor
    .select({
      fieldId: requestValue.fieldId,
      itemIndex: requestValue.itemIndex,
      value: requestValue.value,
      fileUrl: requestValue.fileUrl,
      fileName: requestValue.fileName,
    })
    .from(requestValue)
    .where(eq(requestValue.requestId, requestId))
  const { answers } = answersFromStoredValues(def, rows)
  return hasErrors(validateAnswers(def, answers, { mode: "submit", phase: "documents" }))
}

/**
 * Statut d'une demande dont le questionnaire est complet et payé (ou gratuit) :
 * en attente des pièces s'il en manque, sinon soumise aux agents.
 */
export async function statusAfterQuestionnaire(
  executor: Executor,
  requestId: number,
  documentTypeId: number
): Promise<Extract<RequestStatus, "awaiting_documents" | "submitted">> {
  return (await hasMissingRequiredDocuments(executor, requestId, documentTypeId)) ? "awaiting_documents" : "submitted"
}
