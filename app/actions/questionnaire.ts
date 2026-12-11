"use server"

import { and, eq, inArray } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { documentField, documentFieldGroup, documentStep, documentType, requestValue } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { createAuditLog } from "@/lib/audit"
import { requireAdmin } from "@/lib/authz"
import { publicIdSchema } from "@/lib/public-id"
import { questionnaireSchema } from "@/lib/questionnaire-rules"
import { fieldTypeHasOptions } from "@/lib/status"

/**
 * Enregistre le questionnaire complet d'une démarche (étapes, blocs répétables, champs,
 * conditions). Mise à jour différentielle : les éléments existants gardent leur
 * identifiant (les demandes déjà déposées gardent leurs libellés) ; un champ retiré est
 * supprimé s'il n'a jamais servi, archivé sinon ; une étape ou un bloc retiré est supprimé
 * s'il n'est plus référencé, archivé sinon.
 */
export async function adminSaveQuestionnaire(documentTypeId: string, questionnaire: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const typePublicId = publicIdSchema.parse(documentTypeId)
    const input = questionnaireSchema.parse(questionnaire)

    await db.transaction(async (tx) => {
      const [docType] = await tx
        .select({ id: documentType.id })
        .from(documentType)
        .where(eq(documentType.publicId, typePublicId))
        .limit(1)
        .for("update")
      if (!docType) throw new ActionError("Démarche introuvable")
      const typeId = docType.id
      const now = new Date()

      const [existingSteps, existingGroups, existingFields] = await Promise.all([
        tx
          .select({ id: documentStep.id })
          .from(documentStep)
          .where(and(eq(documentStep.documentTypeId, typeId), eq(documentStep.archived, false))),
        tx
          .select({ id: documentFieldGroup.id })
          .from(documentFieldGroup)
          .where(and(eq(documentFieldGroup.documentTypeId, typeId), eq(documentFieldGroup.archived, false))),
        tx
          .select({ id: documentField.id })
          .from(documentField)
          .where(and(eq(documentField.documentTypeId, typeId), eq(documentField.archived, false))),
      ])
      const known = {
        steps: new Set(existingSteps.map((s) => s.id)),
        groups: new Set(existingGroups.map((g) => g.id)),
        fields: new Set(existingFields.map((f) => f.id)),
      }
      if (input.steps.some((s) => s.id !== undefined && !known.steps.has(s.id))) throw new ActionError("Étape inconnue pour cette démarche")
      if (input.groups.some((g) => g.id !== undefined && !known.groups.has(g.id))) throw new ActionError("Bloc inconnu pour cette démarche")
      if (input.fields.some((f) => f.id !== undefined && !known.fields.has(f.id))) throw new ActionError("Champ inconnu pour cette démarche")

      // 1. Étapes (ordre = position dans la liste).
      const stepIds = new Map<string, number>()
      for (const [index, step] of input.steps.entries()) {
        const values = { title: step.title, description: step.description || null, sortOrder: (index + 1) * 10 }
        if (step.id !== undefined) {
          await tx.update(documentStep).set({ ...values, updatedAt: now }).where(eq(documentStep.id, step.id))
          stepIds.set(step.ref, step.id)
        } else {
          const [created] = await tx.insert(documentStep).values({ ...values, documentTypeId: typeId }).returning({ id: documentStep.id })
          stepIds.set(step.ref, created.id)
        }
      }

      // 2. Blocs retirés : archivés d'abord (libère leur clé), supprimés à la fin s'ils ne servent plus.
      const keptGroupIds = new Set(input.groups.flatMap((g) => (g.id !== undefined ? [g.id] : [])))
      const removedGroupIds = [...known.groups].filter((id) => !keptGroupIds.has(id))
      if (removedGroupIds.length > 0) {
        await tx.update(documentFieldGroup).set({ archived: true, updatedAt: now }).where(inArray(documentFieldGroup.id, removedGroupIds))
      }

      const groupIds = new Map<string, number>()
      const groupStep = new Map<string, number>()
      for (const group of input.groups) {
        const stepId = stepIds.get(group.stepRef)!
        const values = {
          stepId,
          key: group.key,
          label: group.label,
          itemLabel: group.itemLabel,
          minItems: group.minItems,
          maxItems: group.maxItems,
          visibleIf: group.visibleIf ?? null,
          sortOrder: group.sortOrder,
        }
        groupStep.set(group.ref, stepId)
        if (group.id !== undefined) {
          await tx.update(documentFieldGroup).set({ ...values, updatedAt: now }).where(eq(documentFieldGroup.id, group.id))
          groupIds.set(group.ref, group.id)
        } else {
          const [created] = await tx
            .insert(documentFieldGroup)
            .values({ ...values, documentTypeId: typeId })
            .returning({ id: documentFieldGroup.id })
          groupIds.set(group.ref, created.id)
        }
      }

      // 3. Champs retirés : archivés s'ils ont servi, supprimés sinon.
      const keptFieldIds = new Set(input.fields.flatMap((f) => (f.id !== undefined ? [f.id] : [])))
      const removedFieldIds = [...known.fields].filter((id) => !keptFieldIds.has(id))
      let archivedFields: number[] = []
      let deletedFields: number[] = []
      if (removedFieldIds.length > 0) {
        const used = await tx
          .selectDistinct({ fieldId: requestValue.fieldId })
          .from(requestValue)
          .where(inArray(requestValue.fieldId, removedFieldIds))
        const usedIds = new Set(used.map((u) => u.fieldId))
        archivedFields = removedFieldIds.filter((id) => usedIds.has(id))
        deletedFields = removedFieldIds.filter((id) => !usedIds.has(id))
        if (archivedFields.length > 0) {
          await tx.update(documentField).set({ archived: true, updatedAt: now }).where(inArray(documentField.id, archivedFields))
        }
        if (deletedFields.length > 0) {
          await tx.delete(documentField).where(inArray(documentField.id, deletedFields))
        }
      }

      const toRow = (f: (typeof input.fields)[number]) => ({
        stepId: f.groupRef ? groupStep.get(f.groupRef)! : stepIds.get(f.stepRef)!,
        groupId: f.groupRef ? groupIds.get(f.groupRef)! : null,
        label: f.label,
        fieldKey: f.fieldKey,
        fieldType: f.fieldType,
        required: f.required,
        options: fieldTypeHasOptions(f.fieldType) ? (f.options ?? []) : null,
        helpText: f.helpText || null,
        placeholder: f.placeholder || null,
        visibleIf: f.visibleIf ?? null,
        phase: f.phase,
        sortOrder: f.sortOrder,
      })

      const updates = input.fields.filter((f) => f.id !== undefined)
      for (const f of updates) {
        await tx
          .update(documentField)
          .set({ ...toRow(f), updatedAt: now })
          .where(and(eq(documentField.id, f.id!), eq(documentField.documentTypeId, typeId)))
      }
      const inserts = input.fields.filter((f) => f.id === undefined)
      if (inserts.length > 0) {
        await tx.insert(documentField).values(inserts.map((f) => ({ ...toRow(f), documentTypeId: typeId })))
      }

      // 4. Nettoyage : un bloc ou une étape retirés ne restent (archivés) que s'ils sont
      //    encore référencés, par exemple par un champ archivé utilisé dans une demande.
      let deletedGroups: number[] = []
      if (removedGroupIds.length > 0) {
        const referenced = await tx
          .selectDistinct({ id: documentField.groupId })
          .from(documentField)
          .where(inArray(documentField.groupId, removedGroupIds))
        const referencedIds = new Set(referenced.map((r) => r.id))
        deletedGroups = removedGroupIds.filter((id) => !referencedIds.has(id))
        if (deletedGroups.length > 0) await tx.delete(documentFieldGroup).where(inArray(documentFieldGroup.id, deletedGroups))
      }

      const keptStepIds = new Set(stepIds.values())
      const removedStepIds = [...known.steps].filter((id) => !keptStepIds.has(id))
      let deletedSteps: number[] = []
      if (removedStepIds.length > 0) {
        await tx.update(documentStep).set({ archived: true, updatedAt: now }).where(inArray(documentStep.id, removedStepIds))
        const [byField, byGroup] = await Promise.all([
          tx.selectDistinct({ id: documentField.stepId }).from(documentField).where(inArray(documentField.stepId, removedStepIds)),
          tx
            .selectDistinct({ id: documentFieldGroup.stepId })
            .from(documentFieldGroup)
            .where(inArray(documentFieldGroup.stepId, removedStepIds)),
        ])
        const referencedIds = new Set([...byField, ...byGroup].map((r) => r.id))
        deletedSteps = removedStepIds.filter((id) => !referencedIds.has(id))
        if (deletedSteps.length > 0) await tx.delete(documentStep).where(inArray(documentStep.id, deletedSteps))
      }

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "DOCUMENT_FIELDS_UPDATED",
          entityType: "document_type",
          entityId: typeId,
          details: {
            steps: input.steps.length,
            groups: input.groups.length,
            fieldsUpdated: updates.length,
            fieldsCreated: inserts.length,
            archived: archivedFields,
            deleted: deletedFields,
            groupsRemoved: removedGroupIds,
            groupsDeleted: deletedGroups,
            stepsRemoved: removedStepIds,
            stepsDeleted: deletedSteps,
          },
        },
        tx
      )
    })

    revalidatePath("/admin/demarches")
    revalidatePath(`/admin/demarches/${typePublicId}/champs`)
    revalidatePath("/dashboard/nouvelle-demande")
    return undefined
  })
}
