"use server"

import { and, eq, isNull } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { documentType, request, requestDeliverable, requestEvent, user } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { createAuditLog } from "@/lib/audit"
import { requireStaff } from "@/lib/authz"
import { notifyDeliverableAvailable } from "@/lib/notifications"
import { publicIdSchema } from "@/lib/public-id"
import { DELIVERABLE_UPLOAD_TYPES, getDeliverableBlobPathname, verifyUploadedBlob } from "@/lib/uploads"

// Documents finaux (livrables) déposés par le personnel sur une demande.
// Le fichier est téléversé par le navigateur via /api/uploads sous
// deliverables/{publicId de la demande}/ ; l'action revérifie chemin, type et magic bytes.

/** Statuts où l'on peut déposer un document : ni brouillon client, ni demande rejetée. */
const DELIVERABLE_STATUSES = new Set(["submitted", "in_review", "need_info", "completed"])

const addSchema = z.object({
  requestId: publicIdSchema,
  label: z
    .string()
    .trim()
    .min(2, "Indiquez le nom du document (ex. « Extrait RCCM »)")
    .max(120, "Nom du document trop long (120 caractères maximum)"),
  fileUrl: z.string().trim().min(1, "Fichier manquant").max(2000, "Fichier invalide"),
  fileName: z
    .string()
    .trim()
    .min(1, "Nom de fichier manquant")
    .max(200, "Nom de fichier trop long")
    .transform((name) => name.replace(/[\u0000-\u001f\u007f]/g, "_")),
})

export async function addDeliverableAction(input: {
  requestId: string
  label: string
  fileUrl: string
  fileName: string
}): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const me = await requireStaff()
    const data = addSchema.parse(input)

    if (!getDeliverableBlobPathname(data.fileUrl, data.requestId)) {
      throw new ActionError("Fichier non autorisé pour cette demande")
    }
    // Lecture du blob (HTTP) avant la transaction.
    const check = await verifyUploadedBlob(data.fileUrl, DELIVERABLE_UPLOAD_TYPES)
    if (!check.ok) throw new ActionError(check.error)

    const outcome = await db.transaction(async (tx) => {
      const [req] = await tx
        .select()
        .from(request)
        .where(eq(request.publicId, data.requestId))
        .limit(1)
        .for("update")
      if (!req) throw new ActionError("Demande introuvable")
      if (!DELIVERABLE_STATUSES.has(req.status)) {
        throw new ActionError("Impossible de déposer un document sur un brouillon ou une demande rejetée")
      }

      const [duplicate] = await tx
        .select({ id: requestDeliverable.id })
        .from(requestDeliverable)
        .where(eq(requestDeliverable.fileUrl, data.fileUrl))
        .limit(1)
      if (duplicate) throw new ActionError("Ce fichier a déjà été déposé")

      const [created] = await tx
        .insert(requestDeliverable)
        .values({
          requestId: req.id,
          label: data.label,
          fileUrl: data.fileUrl,
          fileName: data.fileName,
          contentType: check.contentType,
          size: check.size,
          uploadedBy: me.id,
        })
        .returning({ id: requestDeliverable.id, publicId: requestDeliverable.publicId })

      await tx.insert(requestEvent).values({
        requestId: req.id,
        actorId: me.id,
        actorName: me.name,
        type: "deliverable_added",
        message: `Document disponible : ${data.label}`,
      })

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "DELIVERABLE_ADDED",
          entityType: "request_deliverable",
          entityId: created.id,
          details: { reference: req.reference, label: data.label, fileName: data.fileName },
        },
        tx
      )

      // Une demande déjà terminée : le client est prévenu du nouveau document.
      // Sinon, il le sera au passage à « Terminée » (adminUpdateRequestStatus).
      let notification = null
      if (req.status === "completed") {
        const [client] = await tx
          .select({ email: user.email, name: user.name, documentTypeName: documentType.name })
          .from(user)
          .innerJoin(documentType, eq(documentType.id, req.documentTypeId))
          .where(eq(user.id, req.userId))
          .limit(1)
        notification = client ? { ...client, reference: req.reference } : null
      }
      return { publicId: created.publicId, notification }
    })

    if (outcome.notification) {
      await notifyDeliverableAvailable({
        to: outcome.notification.email,
        name: outcome.notification.name,
        requestPublicId: data.requestId,
        reference: outcome.notification.reference,
        documentTypeName: outcome.notification.documentTypeName,
        labels: [data.label],
      })
    }

    revalidatePath(`/admin/demandes/${data.requestId}`)
    revalidatePath(`/dashboard/demandes/${data.requestId}`)
    return { id: outcome.publicId }
  })
}

export async function archiveDeliverableAction(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireStaff()
    const deliverableId = publicIdSchema.parse(id)

    const requestPublicId = await db.transaction(async (tx) => {
      const [target] = await tx
        .select({
          id: requestDeliverable.id,
          requestId: requestDeliverable.requestId,
          label: requestDeliverable.label,
          archivedAt: requestDeliverable.archivedAt,
        })
        .from(requestDeliverable)
        .where(eq(requestDeliverable.publicId, deliverableId))
        .limit(1)
      if (!target) throw new ActionError("Document introuvable")

      // Verrou sur la demande : sérialise avec le passage à « Terminée ».
      const [req] = await tx
        .select({ id: request.id, publicId: request.publicId, reference: request.reference, status: request.status })
        .from(request)
        .where(eq(request.id, target.requestId))
        .limit(1)
        .for("update")
      if (!req) throw new ActionError("Demande introuvable")
      if (target.archivedAt) throw new ActionError("Ce document a déjà été retiré")

      if (req.status === "completed") {
        const active = await tx
          .select({ id: requestDeliverable.id })
          .from(requestDeliverable)
          .where(and(eq(requestDeliverable.requestId, req.id), isNull(requestDeliverable.archivedAt)))
        if (active.length <= 1) {
          throw new ActionError(
            "Une demande terminée doit garder au moins un document : déposez le document de remplacement avant de retirer celui-ci"
          )
        }
      }

      await tx
        .update(requestDeliverable)
        .set({ archivedAt: new Date(), archivedBy: me.id })
        .where(and(eq(requestDeliverable.id, target.id), isNull(requestDeliverable.archivedAt)))

      await tx.insert(requestEvent).values({
        requestId: req.id,
        actorId: me.id,
        actorName: me.name,
        type: "deliverable_archived",
        message: `Document retiré : ${target.label}`,
      })

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "DELIVERABLE_ARCHIVED",
          entityType: "request_deliverable",
          entityId: target.id,
          details: { reference: req.reference, label: target.label },
        },
        tx
      )
      return req.publicId
    })

    revalidatePath(`/admin/demandes/${requestPublicId}`)
    revalidatePath(`/dashboard/demandes/${requestPublicId}`)
    return undefined
  })
}
