import "server-only"

import { eq } from "drizzle-orm"
import { db } from "@/lib/db"
import { documentType, request, requestDeliverable, requestEvent, user } from "@/lib/db/schema"
import { createAuditLog } from "@/lib/audit"
import type { SessionUser } from "@/lib/session"

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Statuts où l'on peut déposer un document : ni brouillon client, ni demande rejetée. */
export const DELIVERABLE_STATUSES = new Set(["submitted", "in_review", "need_info", "completed"])

export type DeliverableNotification = {
  email: string
  name: string
  reference: string
  documentTypeName: string
}

/**
 * Enregistre un document final déjà vérifié (chemin, type, magic bytes) sur une demande
 * verrouillée par l'appelant : ligne, événement visible du client et journal d'audit.
 * Renvoie le destinataire de l'e-mail à envoyer après commit (demande déjà terminée).
 */
export async function insertDeliverable(
  tx: Tx,
  me: SessionUser,
  req: typeof request.$inferSelect,
  data: { label: string; fileUrl: string; fileName: string; contentType: string; size: number },
  audit: Record<string, unknown> = {}
): Promise<{ id: number; publicId: string; notification: DeliverableNotification | null }> {
  const [created] = await tx
    .insert(requestDeliverable)
    .values({
      requestId: req.id,
      label: data.label,
      fileUrl: data.fileUrl,
      fileName: data.fileName,
      contentType: data.contentType,
      size: data.size,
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
      details: { reference: req.reference, label: data.label, fileName: data.fileName, ...audit },
    },
    tx
  )

  // Une demande déjà terminée : le client est prévenu du nouveau document.
  // Sinon, il le sera au passage à « Terminée » (adminUpdateRequestStatus).
  let notification: DeliverableNotification | null = null
  if (req.status === "completed") {
    const [client] = await tx
      .select({ email: user.email, name: user.name, documentTypeName: documentType.name })
      .from(user)
      .innerJoin(documentType, eq(documentType.id, req.documentTypeId))
      .where(eq(user.id, req.userId))
      .limit(1)
    notification = client ? { ...client, reference: req.reference } : null
  }
  return { id: created.id, publicId: created.publicId, notification }
}
