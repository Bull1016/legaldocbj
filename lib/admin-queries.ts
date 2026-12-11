import "server-only"

import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql, type SQL } from "drizzle-orm"
import { listRequestMessages } from "@/lib/messages"
import { db } from "@/lib/db"
import { auditLog, documentField, documentType, documentTypeTemplate, invoice, legalAdvice, legalTemplate, request, requestAct, requestDeliverable, requestEvent, requestValue, resourceArticle, user } from "@/lib/db/schema"
import { alias } from "drizzle-orm/pg-core"
import { requireAdmin, requireStaff } from "@/lib/authz"
import type { CategoryDomain } from "@/lib/categories"
import { listCategories } from "@/lib/category-store"
import { getActiveSubscription, prioritySql } from "@/lib/entitlements"
import { canStaffAccessRequest, canStaffAssign, staffRequestScope } from "@/lib/request-access"
import { planEntitlements, planName } from "@/lib/plans"

/** Demandes encore à traiter : la priorité des abonnés n'ordonne que celles-ci (lot G). */
const OPEN_REQUEST_STATUSES = ["awaiting_documents", "submitted", "in_review", "need_info"] as const
const OPEN_ADVICE_STATUSES = ["pending", "assigned"] as const

// Lectures du back-office. Ce ne sont pas des server actions : elles sont appelées
// depuis des Server Components et revérifient malgré tout le rôle.

export const PAGE_SIZE = 50

export async function adminGetStats() {
  const me = await requireStaff()

  // Agent : ses demandes et la file « non assignées » (D9).
  const [byStatus, [totalUsers], [totalTypes]] = await Promise.all([
    db.select({ status: request.status, value: count() }).from(request).where(staffRequestScope(me)).groupBy(request.status),
    db.select({ value: count() }).from(user),
    db.select({ value: count() }).from(documentType),
  ])

  const countOf = (status: string) => byStatus.find((r) => r.status === status)?.value ?? 0
  return {
    requests: {
      total: byStatus.reduce((sum, r) => sum + r.value, 0),
      submitted: countOf("submitted"),
      inReview: countOf("in_review"),
      needInfo: countOf("need_info"),
      awaitingDocuments: countOf("awaiting_documents"),
      completed: countOf("completed"),
    },
    users: { total: totalUsers?.value ?? 0 },
    documentTypes: { total: totalTypes?.value ?? 0 },
  }
}

export async function adminGetRequests({ limit = PAGE_SIZE, offset = 0 }: { limit?: number; offset?: number } = {}) {
  const me = await requireStaff()

  return db
    .select({
      // `id` des listes = UUID public (liens) ; l'id interne ne sort pas du serveur.
      id: request.publicId,
      reference: request.reference,
      status: request.status,
      createdAt: request.createdAt,
      updatedAt: request.updatedAt,
      documentTypeName: documentType.name,
      clientName: user.name,
      clientEmail: user.email,
      assignedToId: request.assignedTo,
      // Client abonné à une offre prioritaire (abonnement actif, non échu).
      priority: prioritySql(request.userId),
      // Dernier reçu émis pour la demande (UUID public), s'il y en a un.
      invoiceId: sql<string | null>`(select ${invoice.publicId} from ${invoice} where ${invoice.requestId} = ${request.id} order by ${invoice.issuedAt} desc limit 1)`,
    })
    .from(request)
    .leftJoin(documentType, eq(request.documentTypeId, documentType.id))
    .leftJoin(user, eq(request.userId, user.id))
    .where(staffRequestScope(me))
    // File triée par offre : demandes à traiter des clients prioritaires d'abord.
    .orderBy(desc(sql`(${prioritySql(request.userId)} and ${inArray(request.status, [...OPEN_REQUEST_STATUSES])})`), desc(request.createdAt))
    .limit(limit)
    .offset(offset)
}

export async function adminCountRequests() {
  const me = await requireStaff()
  const [row] = await db.select({ value: count() }).from(request).where(staffRequestScope(me))
  return row?.value ?? 0
}

export async function adminGetRequestDetail(publicId: string) {
  const me = await requireStaff()

  const [req] = await db.select().from(request).where(eq(request.publicId, publicId)).limit(1)
  // Demande assignée à un autre agent : introuvable pour celui-ci (D9).
  if (!req || !canStaffAccessRequest(me, req)) return null
  const id = req.id

  const [[docType], [client], values, events, assignees, deliverables, invoices, messages] = await Promise.all([
    db.select().from(documentType).where(eq(documentType.id, req.documentTypeId)).limit(1),
    db
      .select({ id: user.id, name: user.name, email: user.email, role: user.role, createdAt: user.createdAt })
      .from(user)
      .where(eq(user.id, req.userId))
      .limit(1),
    db.select().from(requestValue).where(eq(requestValue.requestId, id)),
    db.select().from(requestEvent).where(eq(requestEvent.requestId, id)).orderBy(desc(requestEvent.createdAt), desc(requestEvent.id)),
    db
      .select({ id: user.id, name: user.name, email: user.email, role: user.role })
      .from(user)
      .where(inArray(user.role, ["admin", "agent"]))
      .orderBy(asc(user.name)),
    // Archivés compris (affichés comme retirés) ; jamais l'URL du blob ni l'id interne.
    db
      .select({
        id: requestDeliverable.publicId,
        label: requestDeliverable.label,
        fileName: requestDeliverable.fileName,
        contentType: requestDeliverable.contentType,
        size: requestDeliverable.size,
        createdAt: requestDeliverable.createdAt,
        archivedAt: requestDeliverable.archivedAt,
        uploadedByName: user.name,
      })
      .from(requestDeliverable)
      .leftJoin(user, eq(user.id, requestDeliverable.uploadedBy))
      .where(eq(requestDeliverable.requestId, id))
      .orderBy(asc(requestDeliverable.createdAt), asc(requestDeliverable.id)),
    db
      .select({ id: invoice.publicId, number: invoice.number, total: invoice.total, issuedAt: invoice.issuedAt })
      .from(invoice)
      .where(eq(invoice.requestId, id))
      .orderBy(desc(invoice.issuedAt)),
    listRequestMessages(id),
  ])

  // Offre active du client : priorité et formalités incluses (lot G).
  const clientSubscription = await getActiveSubscription(req.userId)
  return {
    request: req,
    documentType: docType,
    client,
    values,
    events,
    // Un agent ne peut assigner qu'à lui-même (ou remettre dans la file).
    assignees: assignees.filter((a) => canStaffAssign(me, a.id)),
    deliverables,
    invoices,
    messages,
    clientPlan: clientSubscription ? { id: clientSubscription.plan, name: planName(clientSubscription.plan), priority: planEntitlements(clientSubscription.plan).priority } : null,
  }
}

export async function adminGetUsers({ limit = PAGE_SIZE, offset = 0 }: { limit?: number; offset?: number } = {}) {
  await requireAdmin()
  return db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      emailVerified: user.emailVerified,
      twoFactorEnabled: user.twoFactorEnabled,
      createdAt: user.createdAt,
    })
    .from(user)
    .orderBy(desc(user.createdAt))
    .limit(limit)
    .offset(offset)
}

export async function adminCountUsers() {
  await requireAdmin()
  const [row] = await db.select({ value: count() }).from(user)
  return row?.value ?? 0
}

export async function adminGetDocumentTypes() {
  await requireAdmin()

  return db
    .select({
      // `id` des listes = UUID public (liens) ; l'id interne ne sort pas du serveur.
      id: documentType.publicId,
      name: documentType.name,
      slug: documentType.slug,
      description: documentType.description,
      category: documentType.category,
      categoryId: documentType.categoryId,
      price: documentType.price,
      active: documentType.active,
      country: documentType.country,
      createdBy: documentType.createdBy,
      createdAt: documentType.createdAt,
      updatedAt: documentType.updatedAt,
      fieldCount: sql<number>`count(${documentField.id})::int`,
    })
    .from(documentType)
    .leftJoin(
      documentField,
      and(eq(documentField.documentTypeId, documentType.id), eq(documentField.archived, false))
    )
    .groupBy(documentType.id)
    .orderBy(asc(documentType.name))
}

export async function adminGetAuditLogs({
  limit = PAGE_SIZE,
  offset = 0,
  action,
  search,
}: {
  limit?: number
  offset?: number
  action?: string
  search?: string
} = {}) {
  await requireAdmin()

  const filters: SQL[] = []
  if (action) filters.push(eq(auditLog.action, action))
  if (search) {
    const pattern = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
    const match = or(
      ilike(auditLog.actorName, pattern),
      ilike(auditLog.entityId, pattern),
      ilike(auditLog.details, pattern),
      ilike(auditLog.ipAddress, pattern)
    )
    if (match) filters.push(match)
  }
  const where = filters.length > 0 ? and(...filters) : undefined

  const [rows, [total], actions] = await Promise.all([
    db
      .select()
      .from(auditLog)
      .where(where)
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(auditLog).where(where),
    db.selectDistinct({ action: auditLog.action }).from(auditLog).orderBy(asc(auditLog.action)),
  ])

  return { rows, total: total?.value ?? 0, actions: actions.map((a) => a.action) }
}

export async function staffGetLegalAdvice({
  limit = PAGE_SIZE,
  offset = 0,
  status,
}: { limit?: number; offset?: number; status?: string } = {}) {
  await requireStaff()
  const agent = alias(user, "agent")
  const where = status ? eq(legalAdvice.status, status) : undefined
  const [rows, [total]] = await Promise.all([
    db
      .select({
      // `id` des listes = UUID public (liens) ; l'id interne ne sort pas du serveur.
        id: legalAdvice.publicId,
        subject: legalAdvice.subject,
        category: legalAdvice.category,
        status: legalAdvice.status,
        createdAt: legalAdvice.createdAt,
        clientName: user.name,
        agentName: agent.name,
        priority: prioritySql(legalAdvice.userId),
      })
      .from(legalAdvice)
      .leftJoin(user, eq(user.id, legalAdvice.userId))
      .leftJoin(agent, eq(agent.id, legalAdvice.assignedAgentId))
      .where(where)
      .orderBy(
        desc(sql`(${prioritySql(legalAdvice.userId)} and ${inArray(legalAdvice.status, [...OPEN_ADVICE_STATUSES])})`),
        desc(legalAdvice.createdAt)
      )
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(legalAdvice).where(where),
  ])
  return { rows, total: total?.value ?? 0 }
}

export async function staffGetLegalAdviceDetail(publicId: string) {
  await requireStaff()
  const [row] = await db.select().from(legalAdvice).where(eq(legalAdvice.publicId, publicId)).limit(1)
  if (!row) return null
  const [[client], assignees, [answeredBy]] = await Promise.all([
    db.select({ name: user.name, email: user.email }).from(user).where(eq(user.id, row.userId)).limit(1),
    db
      .select({ id: user.id, name: user.name, role: user.role })
      .from(user)
      .where(inArray(user.role, ["admin", "agent"]))
      .orderBy(asc(user.name)),
    row.answeredBy
      ? db.select({ name: user.name }).from(user).where(eq(user.id, row.answeredBy)).limit(1)
      : Promise.resolve([] as { name: string }[]),
  ])
  return { advice: row, client, assignees, answeredByName: answeredBy?.name ?? null }
}

export async function adminGetCategories(domain: CategoryDomain) {
  await requireAdmin()
  return listCategories(domain)
}

export async function adminGetTemplates() {
  await requireAdmin()
  return db.select().from(legalTemplate).orderBy(asc(legalTemplate.category), asc(legalTemplate.title))
}

export async function adminGetTemplate(publicId: string) {
  await requireAdmin()
  const [row] = await db.select().from(legalTemplate).where(eq(legalTemplate.publicId, publicId)).limit(1)
  return row ?? null
}

export async function adminGetArticles() {
  await requireAdmin()
  return db
    .select({
      // `id` des listes = UUID public (liens) ; l'id interne ne sort pas du serveur.
      id: resourceArticle.publicId,
      title: resourceArticle.title,
      slug: resourceArticle.slug,
      category: resourceArticle.category,
      published: resourceArticle.published,
      updatedAt: resourceArticle.updatedAt,
    })
    .from(resourceArticle)
    .where(isNull(resourceArticle.archivedAt))
    .orderBy(desc(resourceArticle.updatedAt))
}

export async function adminGetArticle(publicId: string) {
  await requireAdmin()
  const [row] = await db
    .select()
    .from(resourceArticle)
    .where(and(eq(resourceArticle.publicId, publicId), isNull(resourceArticle.archivedAt)))
    .limit(1)
  return row ?? null
}

/** Actes générés d'une demande (lot E1) et nombre de modèles actifs de sa démarche. */
export async function adminGetRequestActs(requestId: number, documentTypeId: number) {
  await requireStaff()
  const [acts, [{ links }]] = await Promise.all([
    db
      .select({
        id: requestAct.publicId,
        label: requestAct.label,
        format: requestAct.format,
        content: requestAct.content,
        missing: requestAct.missing,
        status: requestAct.status,
        updatedAt: requestAct.updatedAt,
        publishedAt: requestAct.publishedAt,
        updatedByName: user.name,
        linkId: documentTypeTemplate.publicId,
      })
      .from(requestAct)
      .leftJoin(user, eq(user.id, requestAct.updatedBy))
      .leftJoin(documentTypeTemplate, eq(documentTypeTemplate.id, requestAct.documentTemplateId))
      .where(eq(requestAct.requestId, requestId))
      .orderBy(asc(requestAct.status), asc(requestAct.createdAt), asc(requestAct.id)),
    db
      .select({ links: count() })
      .from(documentTypeTemplate)
      .where(and(eq(documentTypeTemplate.documentTypeId, documentTypeId), eq(documentTypeTemplate.active, true))),
  ])
  return { acts: acts.map((a) => ({ ...a, format: a.format === "pdf" ? ("pdf" as const) : ("docx" as const) })), activeLinks: links }
}
