import { listRequestMessages } from "@/lib/messages"
import { db } from "@/lib/db"
import "server-only"

import { company, documentType, documentField, invoice, legalAdvice, obligation, payment, request, requestDeliverable, requestEvent, requestValue, subscription } from "@/lib/db/schema"
import { and, asc, desc, eq, inArray, isNotNull, isNull } from "drizzle-orm"
import { requireUser } from "@/lib/session"

// Colonnes d'un reçu dans les listes : UUID public, jamais l'id interne.
const invoiceListColumns = {
  id: invoice.publicId,
  number: invoice.number,
  total: invoice.total,
  issuedAt: invoice.issuedAt,
}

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
      // `id` des listes = UUID public (liens) ; l'id interne ne sort pas du serveur.
      id: request.publicId,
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
export async function getMyRequestDetail(publicId: string) {
  const user = await requireUser()
  const [req] = await db
    .select()
    .from(request)
    .where(and(eq(request.publicId, publicId), eq(request.userId, user.id)))
    .limit(1)
  if (!req) return null
  const id = req.id

  const [[docType], values, events, fields, deliverables, invoices, messages] = await Promise.all([
    db.select().from(documentType).where(eq(documentType.id, req.documentTypeId)).limit(1),
    db.select().from(requestValue).where(eq(requestValue.requestId, id)),
    db.select().from(requestEvent).where(eq(requestEvent.requestId, id)).orderBy(desc(requestEvent.createdAt), desc(requestEvent.id)),
    // Archivés compris : l'historique garde ses libellés.
    db
      .select()
      .from(documentField)
      .where(eq(documentField.documentTypeId, req.documentTypeId))
      .orderBy(asc(documentField.sortOrder), asc(documentField.id)),
    // Documents finaux non retirés ; jamais l'URL du blob.
    db
      .select({
        id: requestDeliverable.publicId,
        label: requestDeliverable.label,
        fileName: requestDeliverable.fileName,
        size: requestDeliverable.size,
        createdAt: requestDeliverable.createdAt,
      })
      .from(requestDeliverable)
      .where(and(eq(requestDeliverable.requestId, id), isNull(requestDeliverable.archivedAt)))
      .orderBy(asc(requestDeliverable.createdAt), asc(requestDeliverable.id)),
    db
      .select(invoiceListColumns)
      .from(invoice)
      .where(and(eq(invoice.requestId, id), eq(invoice.userId, user.id)))
      .orderBy(desc(invoice.issuedAt)),
    listRequestMessages(id),
  ])

  return { request: req, documentType: docType, values, events, fields, deliverables, invoices, messages }
}

export async function getMyLegalAdvice() {
  const user = await requireUser()
  return db
    .select({
      // `id` des listes = UUID public (liens) ; l'id interne ne sort pas du serveur.
      id: legalAdvice.publicId,
      subject: legalAdvice.subject,
      category: legalAdvice.category,
      status: legalAdvice.status,
      createdAt: legalAdvice.createdAt,
      answeredAt: legalAdvice.answeredAt,
    })
    .from(legalAdvice)
    .where(eq(legalAdvice.userId, user.id))
    .orderBy(desc(legalAdvice.createdAt))
}

export async function getMyLegalAdviceDetail(publicId: string) {
  const user = await requireUser()
  const [row] = await db
    .select()
    .from(legalAdvice)
    .where(and(eq(legalAdvice.publicId, publicId), eq(legalAdvice.userId, user.id)))
    .limit(1)
  return row ?? null
}

/** Reçus de l'utilisateur connecté (démarches et abonnements), du plus récent au plus ancien. */
export async function getMyInvoices() {
  const user = await requireUser()
  const rows = await db
    .select({ ...invoiceListColumns, lines: invoice.lines, requestPublicId: request.publicId })
    .from(invoice)
    .leftJoin(request, eq(request.id, invoice.requestId))
    .where(eq(invoice.userId, user.id))
    .orderBy(desc(invoice.issuedAt))
    .limit(50)
  return rows.map(({ lines, ...row }) => ({ ...row, label: lines[0]?.label ?? "Paiement" }))
}

/** Abonnement courant (actif, sinon en attente) et historique des paiements. */
export async function getMySubscription() {
  const user = await requireUser()
  const subs = await db
    .select()
    .from(subscription)
    .where(and(eq(subscription.userId, user.id), inArray(subscription.status, ["active", "pending"])))
    .orderBy(desc(subscription.createdAt))
  const current = subs.find((s) => s.status === "active") ?? subs.find((s) => s.status === "pending") ?? null

  const payments = await db
    .select({
      id: payment.id,
      reference: payment.reference,
      amount: payment.amount,
      status: payment.status,
      createdAt: payment.createdAt,
    })
    .from(payment)
    .where(and(eq(payment.userId, user.id), isNotNull(payment.subscriptionId)))
    .orderBy(desc(payment.createdAt))
    .limit(12)

  return { current, payments }
}

export async function getMyCompanies() {
  const user = await requireUser()
  const companies = await db.select().from(company).where(eq(company.userId, user.id)).orderBy(asc(company.createdAt))
  const obligations = companies.length
    ? await db
        .select()
        .from(obligation)
        .where(inArray(obligation.companyId, companies.map((c) => c.id)))
        .orderBy(asc(obligation.dueDate))
    : []
  return { companies, obligations }
}
