import { db } from "@/lib/db"
import "server-only"

import { documentType, documentField, request, requestEvent, requestValue } from "@/lib/db/schema"
import { and, asc, desc, eq } from "drizzle-orm"
import { requireUser } from "@/lib/session"

// Public: list active document types (the service catalogue).
export async function getActiveDocumentTypes() {
  return db
    .select()
    .from(documentType)
    .where(eq(documentType.active, true))
    .orderBy(asc(documentType.name))
}

export async function getDocumentTypeBySlug(slug: string) {
  const rows = await db
    .select()
    .from(documentType)
    .where(and(eq(documentType.slug, slug), eq(documentType.active, true)))
    .limit(1)
  return rows[0] ?? null
}

// Champs actifs (non archivés) d'une démarche, pour le formulaire client.
export async function getFieldsForDocumentType(documentTypeId: number) {
  return db
    .select()
    .from(documentField)
    .where(and(eq(documentField.documentTypeId, documentTypeId), eq(documentField.archived, false)))
    .orderBy(asc(documentField.sortOrder), asc(documentField.id))
}

// List the current user's requests with the document type name.
export async function getMyRequests() {
  const user = await requireUser()
  return db
    .select({
      id: request.id,
      reference: request.reference,
      status: request.status,
      createdAt: request.createdAt,
      updatedAt: request.updatedAt,
      documentTypeName: documentType.name,
    })
    .from(request)
    .leftJoin(documentType, eq(request.documentTypeId, documentType.id))
    .where(eq(request.userId, user.id))
    .orderBy(desc(request.createdAt))
}

// Detailed view of one of the current user's requests.
export async function getMyRequestDetail(id: number) {
  const user = await requireUser()
  const [req] = await db
    .select()
    .from(request)
    .where(and(eq(request.id, id), eq(request.userId, user.id)))
    .limit(1)
  if (!req) return null

  const [[docType], values, events, fields] = await Promise.all([
    db.select().from(documentType).where(eq(documentType.id, req.documentTypeId)).limit(1),
    db.select().from(requestValue).where(eq(requestValue.requestId, id)),
    db.select().from(requestEvent).where(eq(requestEvent.requestId, id)).orderBy(desc(requestEvent.createdAt)),
    // Archivés compris : l'historique garde ses libellés.
    db
      .select()
      .from(documentField)
      .where(eq(documentField.documentTypeId, req.documentTypeId))
      .orderBy(asc(documentField.sortOrder), asc(documentField.id)),
  ])

  return { request: req, documentType: docType, values, events, fields }
}
