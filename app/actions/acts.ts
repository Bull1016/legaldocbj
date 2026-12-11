"use server"

import { del, put } from "@vercel/blob"
import { and, eq, inArray, notInArray } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { ACT_FORMATS, documentType, documentTypeTemplate, legalTemplate, request, requestAct } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { checkActMapping, remainingMissing } from "@/lib/act-template"
import { buildActFile, loadActLinks, prepareActRendering } from "@/lib/acts"
import { createAuditLog } from "@/lib/audit"
import { requireAdmin, requireStaff } from "@/lib/authz"
import { canStaffAccessRequest } from "@/lib/request-access"
import { DELIVERABLE_STATUSES, insertDeliverable } from "@/lib/deliverables"
import { logger } from "@/lib/logger"
import { notifyDeliverableAvailable } from "@/lib/notifications"
import { publicIdSchema } from "@/lib/public-id"
import { loadFormDefinition } from "@/lib/questionnaire"
import { deliverableUploadPrefix } from "@/lib/uploads"

// Génération des actes (lot E1) : modèles rattachés à une démarche (admin), puis actes
// générés en brouillon sur une demande, relus et modifiés par le personnel, et publiés
// comme documents finaux. Jamais de livraison au client sans cette relecture.

/** Longueur maximale du texte d'un acte. */
const ACT_MAX_LENGTH = 200_000

/** Statuts où l'on peut générer des actes : la demande a été soumise et n'est pas rejetée. */
const ACT_STATUSES = new Set(["awaiting_documents", ...DELIVERABLE_STATUSES])

const markerSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)?$/, "Marqueur invalide (lettres, chiffres et _ ; « bloc.marqueur » dans un bloc)")

const linksSchema = z.object({
  documentTypeId: publicIdSchema,
  links: z
    .array(
      z.object({
        templateId: publicIdSchema,
        label: z
          .string()
          .trim()
          .min(2, "Indiquez le nom de l'acte (ex. « Statuts »)")
          .max(120, "Nom de l'acte trop long (120 caractères maximum)"),
        format: z.enum(ACT_FORMATS, { error: "Format invalide" }),
        active: z.boolean(),
        mapping: z
          .array(z.object({ marker: markerSchema, source: z.string().trim().min(1, "Choisissez un champ").max(100) }))
          .max(100, "Trop de correspondances (100 au maximum)"),
      })
    )
    .max(30, "Trop de modèles d'actes (30 au maximum)"),
})

export type ActTemplatesInput = z.input<typeof linksSchema>

/**
 * Enregistre les modèles d'actes d'une démarche (ordre = ordre de la liste) et leur
 * correspondance marqueur → champ. Un modèle retiré est supprimé : les actes déjà générés
 * en gardent le texte.
 */
export async function adminSaveActTemplates(raw: ActTemplatesInput): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = linksSchema.parse(raw)

    const templateIds = input.links.map((l) => l.templateId)
    if (new Set(templateIds).size !== templateIds.length) {
      throw new ActionError("Un même modèle ne peut être rattaché qu'une fois à la démarche")
    }

    const result = await db.transaction(async (tx) => {
      const [docType] = await tx
        .select({ id: documentType.id, publicId: documentType.publicId, name: documentType.name })
        .from(documentType)
        .where(eq(documentType.publicId, input.documentTypeId))
        .limit(1)
        .for("update")
      if (!docType) throw new ActionError("Démarche introuvable")

      const templates =
        templateIds.length > 0
          ? await tx
              .select({ id: legalTemplate.id, publicId: legalTemplate.publicId, title: legalTemplate.title, content: legalTemplate.content })
              .from(legalTemplate)
              .where(inArray(legalTemplate.publicId, templateIds))
          : []
      const byPublicId = new Map(templates.map((t) => [t.publicId, t]))
      const definition = await loadFormDefinition(docType.id, { executor: tx })

      const rows = input.links.map((link, index) => {
        const template = byPublicId.get(link.templateId)
        if (!template) throw new ActionError("Modèle d'acte introuvable")
        const mapping: Record<string, string> = {}
        for (const { marker, source } of link.mapping) {
          if (Object.hasOwn(mapping, marker)) {
            throw new ActionError(`« ${link.label} » : le marqueur « ${marker} » est associé deux fois`)
          }
          mapping[marker] = source
        }
        const check = checkActMapping(definition, template.content, mapping)
        if (check.errors.length > 0) throw new ActionError(`« ${link.label} » : ${check.errors[0]}`)
        return { templateId: template.id, label: link.label, format: link.format, active: link.active, mapping, sortOrder: (index + 1) * 10 }
      })

      const keptTemplateIds = rows.map((r) => r.templateId)
      await tx
        .delete(documentTypeTemplate)
        .where(
          keptTemplateIds.length > 0
            ? and(eq(documentTypeTemplate.documentTypeId, docType.id), notInArray(documentTypeTemplate.templateId, keptTemplateIds))
            : eq(documentTypeTemplate.documentTypeId, docType.id)
        )

      const now = new Date()
      for (const row of rows) {
        await tx
          .insert(documentTypeTemplate)
          .values({ documentTypeId: docType.id, ...row })
          .onConflictDoUpdate({
            target: [documentTypeTemplate.documentTypeId, documentTypeTemplate.templateId],
            set: { label: row.label, format: row.format, active: row.active, mapping: row.mapping, sortOrder: row.sortOrder, updatedAt: now },
          })
      }

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "DOCUMENT_ACT_TEMPLATES_UPDATED",
          entityType: "document_type",
          entityId: docType.id,
          details: { name: docType.name, templates: rows.map((r) => r.label) },
        },
        tx
      )
      return docType.publicId
    })

    revalidatePath(`/admin/demarches/${result}/actes`)
    return undefined
  })
}

const generateSchema = z.object({
  requestId: publicIdSchema,
  /** Un seul modèle (publicId du rattachement) ; sinon tous les modèles actifs. */
  templateLinkId: publicIdSchema.optional(),
  /** Remplace le brouillon existant (ses modifications sont perdues). */
  overwrite: z.boolean().optional(),
})

/**
 * Génère les actes d'une demande en brouillon. Un modèle qui a déjà un brouillon est
 * ignoré, sauf `overwrite` (régénération demandée par l'agent).
 */
export async function generateRequestActsAction(
  raw: z.input<typeof generateSchema>
): Promise<ActionResult<{ created: number; updated: number; skipped: number }>> {
  return runAction(async () => {
    const me = await requireStaff()
    const input = generateSchema.parse(raw)

    const [req] = await db.select().from(request).where(eq(request.publicId, input.requestId)).limit(1)
    if (!req || !canStaffAccessRequest(me, req)) throw new ActionError("Demande introuvable")
    if (!ACT_STATUSES.has(req.status)) {
      throw new ActionError("Les actes se génèrent sur une demande soumise (ni brouillon, ni rejetée)")
    }

    let links = await loadActLinks(req.documentTypeId, { activeOnly: !input.templateLinkId })
    if (input.templateLinkId) links = links.filter((l) => l.publicId === input.templateLinkId)
    if (links.length === 0) {
      throw new ActionError(
        input.templateLinkId ? "Modèle d'acte introuvable pour cette démarche" : "Aucun modèle d'acte n'est rattaché à cette démarche"
      )
    }

    // Lectures et rendu avant la transaction.
    const render = await prepareActRendering(req)
    const rendered = links.map((link) => {
      try {
        return { link, ...render(link) }
      } catch (error) {
        logger.warn("Modèle d'acte invalide", { templateId: link.templateId, error })
        throw new ActionError(`Le modèle « ${link.templateTitle} » est invalide : corrigez-le dans « Modèles »`)
      }
    })

    const counts = await db.transaction(async (tx) => {
      const [locked] = await tx.select({ status: request.status }).from(request).where(eq(request.id, req.id)).for("update")
      if (!locked || !ACT_STATUSES.has(locked.status)) throw new ActionError("La demande a changé de statut entre-temps")

      const drafts = await tx
        .select({ id: requestAct.id, documentTemplateId: requestAct.documentTemplateId })
        .from(requestAct)
        .where(and(eq(requestAct.requestId, req.id), eq(requestAct.status, "draft")))
      const draftByLink = new Map(drafts.map((d) => [d.documentTemplateId, d.id]))

      const now = new Date()
      const result = { created: 0, updated: 0, skipped: 0 }
      for (const act of rendered) {
        const values = { label: act.link.label, format: act.link.format, content: act.content, missing: act.missing }
        const existing = draftByLink.get(act.link.id)
        if (existing === undefined) {
          await tx.insert(requestAct).values({
            requestId: req.id,
            documentTemplateId: act.link.id,
            templateId: act.link.templateId,
            ...values,
            generatedBy: me.id,
            updatedBy: me.id,
          })
          result.created++
        } else if (input.overwrite) {
          await tx
            .update(requestAct)
            .set({ ...values, templateId: act.link.templateId, generatedBy: me.id, updatedBy: me.id, createdAt: now, updatedAt: now })
            .where(eq(requestAct.id, existing))
          result.updated++
        } else {
          result.skipped++
        }
      }

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "ACTS_GENERATED",
          entityType: "request",
          entityId: req.id,
          details: { reference: req.reference, ...result, templates: rendered.map((r) => r.link.label) },
        },
        tx
      )
      return result
    })

    revalidatePath(`/admin/demandes/${req.publicId}`)
    return counts
  })
}

/** Brouillon d'acte verrouillé, avec sa demande. */
async function lockDraft(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  actPublicId: string,
  me: { id: string; role: string }
) {
  const [act] = await tx.select().from(requestAct).where(eq(requestAct.publicId, actPublicId)).limit(1).for("update")
  if (!act) throw new ActionError("Acte introuvable")
  if (act.status !== "draft") throw new ActionError("Cet acte a déjà été publié")
  const [req] = await tx.select().from(request).where(eq(request.id, act.requestId)).limit(1)
  // Demande assignée à un autre agent : même réponse qu'un acte inexistant (D9).
  if (!req || !canStaffAccessRequest(me, req)) throw new ActionError("Acte introuvable")
  return { act, req }
}

const updateSchema = z.object({
  id: publicIdSchema,
  label: z.string().trim().min(2, "Indiquez le nom de l'acte").max(120, "Nom de l'acte trop long (120 caractères maximum)"),
  format: z.enum(ACT_FORMATS, { error: "Format invalide" }),
  content: z
    .string()
    .max(ACT_MAX_LENGTH, "Texte trop long")
    .refine((text) => text.trim().length > 0, "Le texte de l'acte est vide"),
})

/** Enregistre les modifications de l'agent sur un brouillon d'acte. */
export async function updateRequestActAction(raw: z.input<typeof updateSchema>): Promise<ActionResult<{ missing: number }>> {
  return runAction(async () => {
    const me = await requireStaff()
    const input = updateSchema.parse(raw)
    const content = input.content.replace(/\r\n?/g, "\n")

    const { requestPublicId, missing } = await db.transaction(async (tx) => {
      const { act, req } = await lockDraft(tx, input.id, me)
      const stillMissing = remainingMissing(content, act.missing)
      await tx
        .update(requestAct)
        .set({ label: input.label, format: input.format, content, missing: stillMissing, updatedBy: me.id, updatedAt: new Date() })
        .where(eq(requestAct.id, act.id))
      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "ACT_UPDATED",
          entityType: "request_act",
          entityId: act.id,
          details: { reference: req.reference, label: input.label },
        },
        tx
      )
      return { requestPublicId: req.publicId, missing: stillMissing.length }
    })

    revalidatePath(`/admin/demandes/${requestPublicId}`)
    return { missing }
  })
}

/** Supprime un brouillon d'acte (jamais visible du client). */
export async function discardRequestActAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireStaff()
    const actId = publicIdSchema.parse(id)

    const requestPublicId = await db.transaction(async (tx) => {
      const { act, req } = await lockDraft(tx, actId, me)
      await tx.delete(requestAct).where(eq(requestAct.id, act.id))
      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "ACT_DISCARDED",
          entityType: "request_act",
          entityId: act.id,
          details: { reference: req.reference, label: act.label },
        },
        tx
      )
      return req.publicId
    })

    revalidatePath(`/admin/demandes/${requestPublicId}`)
    return undefined
  })
}

const publishSchema = z.object({
  id: publicIdSchema,
  /** Publier malgré des valeurs restées « [à compléter] ». */
  allowIncomplete: z.boolean().optional(),
})

/**
 * Publie un brouillon relu comme document final : le fichier (Word ou PDF) est construit
 * côté serveur depuis le texte relu, stocké sous deliverables/{demande}/, puis enregistré
 * comme livrable (visible du client) dans la même transaction que le passage à « publié ».
 */
export async function publishRequestActAction(raw: z.input<typeof publishSchema>): Promise<ActionResult<{ deliverableId: string }>> {
  return runAction(async () => {
    const me = await requireStaff()
    const input = publishSchema.parse(raw)

    const [row] = await db
      .select({ act: requestAct, requestPublicId: request.publicId, status: request.status, assignedTo: request.assignedTo })
      .from(requestAct)
      .innerJoin(request, eq(request.id, requestAct.requestId))
      .where(eq(requestAct.publicId, input.id))
      .limit(1)
    if (!row || !canStaffAccessRequest(me, row)) throw new ActionError("Acte introuvable")
    const { act } = row
    if (act.status !== "draft") throw new ActionError("Cet acte a déjà été publié")
    if (!DELIVERABLE_STATUSES.has(row.status)) {
      throw new ActionError("Publication impossible : la demande doit être soumise, en cours, en attente d'informations ou terminée")
    }
    const missing = remainingMissing(act.content, act.missing)
    if (missing.length > 0 && !input.allowIncomplete) {
      throw new ActionError(`Valeurs à compléter avant publication : ${missing.map((m) => m.placeholder).join(", ")}`)
    }

    // Fichier et stockage (HTTP) hors transaction.
    const format = act.format === "pdf" ? "pdf" : "docx"
    const file = await buildActFile(act.label, act.content, format)
    const blob = await put(`${deliverableUploadPrefix(row.requestPublicId)}${crypto.randomUUID()}-${file.fileName}`, Buffer.from(file.bytes), {
      access: "private",
      contentType: file.contentType,
      addRandomSuffix: false,
    })

    let outcome
    try {
      outcome = await db.transaction(async (tx) => {
        const { act: locked, req } = await lockDraft(tx, input.id, me)
        // Texte modifié pendant la construction du fichier : on ne publie pas une version périmée.
        if (locked.updatedAt.getTime() !== act.updatedAt.getTime()) {
          throw new ActionError("L'acte a été modifié entre-temps : relisez-le puis publiez à nouveau")
        }
        const [lockedReq] = await tx.select().from(request).where(eq(request.id, req.id)).limit(1).for("update")
        if (!DELIVERABLE_STATUSES.has(lockedReq.status)) throw new ActionError("La demande a changé de statut entre-temps")

        const created = await insertDeliverable(
          tx,
          me,
          lockedReq,
          { label: locked.label, fileUrl: blob.url, fileName: file.fileName, contentType: file.contentType, size: file.bytes.length },
          { fromAct: locked.publicId, incomplete: missing.length > 0 }
        )
        const now = new Date()
        await tx
          .update(requestAct)
          .set({ status: "published", deliverableId: created.id, publishedBy: me.id, publishedAt: now, updatedAt: now })
          .where(eq(requestAct.id, locked.id))
        await createAuditLog(
          {
            actorId: me.id,
            actorName: me.name,
            actorRole: me.role,
            action: "ACT_PUBLISHED",
            entityType: "request_act",
            entityId: locked.id,
            details: { reference: lockedReq.reference, label: locked.label, missing: missing.map((m) => m.marker) },
          },
          tx
        )
        return { deliverableId: created.publicId, notification: created.notification, label: locked.label }
      })
    } catch (error) {
      await del(blob.url).catch((delError) => logger.error("Suppression d'un acte non publié impossible", { url: blob.url, error: delError }))
      throw error
    }

    if (outcome.notification) {
      await notifyDeliverableAvailable({
        to: outcome.notification.email,
        name: outcome.notification.name,
        requestPublicId: row.requestPublicId,
        reference: outcome.notification.reference,
        documentTypeName: outcome.notification.documentTypeName,
        labels: [outcome.label],
      })
    }

    revalidatePath(`/admin/demandes/${row.requestPublicId}`)
    revalidatePath(`/dashboard/demandes/${row.requestPublicId}`)
    return { deliverableId: outcome.deliverableId }
  })
}
