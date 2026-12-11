"use server"

import { and, eq, isNull, ne } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { z } from "zod"
import { db } from "@/lib/db"
import { documentOffer, documentType, request, requestDeliverable, requestEvent, user } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { createAuditLog } from "@/lib/audit"
import { resolveCategory } from "@/lib/category-store"
import { notifyDeliverableAvailable, notifyRequestStatusChanged } from "@/lib/notifications"
import { requireAdmin, requireStaff } from "@/lib/authz"
import { canStaffAccessRequest, canStaffAssign } from "@/lib/request-access"
import { publicIdSchema } from "@/lib/public-id"
import { ROLES, isStaff } from "@/lib/roles"
import { REQUEST_STATUSES, STATUS_LABELS, canStaffTransition, type RequestStatus } from "@/lib/status"

// Chaque action : contrôle du rôle → validation Zod → écriture transactionnelle
// → journal d'audit → revalidation. Les lectures sont dans lib/admin-queries.ts.

const idSchema = z.number({ error: "Identifiant invalide" }).int().positive("Identifiant invalide")

// ---------------------------------------------------------------------------
// Demandes
// ---------------------------------------------------------------------------

const updateStatusSchema = z.object({
  id: publicIdSchema,
  status: z.enum(REQUEST_STATUSES as [RequestStatus, ...RequestStatus[]], { error: "Statut inconnu" }),
  message: z.string().trim().max(2000, "Message trop long (2000 caractères maximum)").optional(),
  // « Terminée sans document » : seule façon de clore une demande sans livrable, motif obligatoire.
  withoutDocument: z.boolean().optional(),
})

export async function adminUpdateRequestStatus(
  id: string,
  status: string,
  message: string,
  options: { withoutDocument?: boolean } = {}
): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireStaff()
    const input = updateStatusSchema.parse({ id, status, message, withoutDocument: options?.withoutDocument })

    const notification = await db.transaction(async (tx) => {
      // Verrou : sérialise avec le retrait d'un document final (archiveDeliverableAction).
      const [req] = await tx.select().from(request).where(eq(request.publicId, input.id)).limit(1).for("update")
      if (!req || !canStaffAccessRequest(me, req)) throw new ActionError("Demande introuvable")
      if (!canStaffTransition(req.status, input.status)) {
        throw new ActionError(
          `Transition impossible : ${STATUS_LABELS[req.status as RequestStatus] ?? req.status} → ${STATUS_LABELS[input.status]}`
        )
      }

      // Une demande ne se termine qu'avec au moins un document final, sauf clôture
      // explicite « sans document » motivée.
      let deliverableLabels: string[] = []
      let withoutDocument = false
      if (input.status === "completed") {
        const deliverables = await tx
          .select({ label: requestDeliverable.label })
          .from(requestDeliverable)
          .where(and(eq(requestDeliverable.requestId, req.id), isNull(requestDeliverable.archivedAt)))
        deliverableLabels = deliverables.map((d) => d.label)
        if (deliverableLabels.length === 0) {
          if (!input.withoutDocument) {
            throw new ActionError(
              "Déposez au moins un document final avant de terminer la demande, ou choisissez « Terminée sans document » avec un motif"
            )
          }
          if (!input.message || input.message.length < 5) {
            throw new ActionError("Indiquez le motif de la clôture sans document")
          }
          withoutDocument = true
        }
      }

      // Mise à jour conditionnelle : échoue si quelqu'un a changé le statut entre-temps.
      const updated = await tx
        .update(request)
        .set({ status: input.status, updatedAt: new Date() })
        .where(and(eq(request.id, req.id), eq(request.status, req.status)))
        .returning({ id: request.id })
      if (updated.length === 0) throw new ActionError("La demande a été modifiée entre-temps, rechargez la page")

      await tx.insert(requestEvent).values({
        requestId: req.id,
        actorId: me.id,
        actorName: me.name,
        type: input.status,
        message: withoutDocument
          ? `Terminée sans document : ${input.message}`
          : input.message || `Changement de statut : ${STATUS_LABELS[input.status]}`,
      })

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "REQUEST_STATUS_CHANGED",
          entityType: "request",
          entityId: req.id,
          details: {
            reference: req.reference,
            from: req.status,
            to: input.status,
            ...(input.status === "completed" ? { deliverables: deliverableLabels.length, withoutDocument } : {}),
          },
        },
        tx
      )

      const [client] = await tx
        .select({ email: user.email, name: user.name, documentTypeName: documentType.name })
        .from(user)
        .innerJoin(documentType, eq(documentType.id, req.documentTypeId))
        .where(eq(user.id, req.userId))
        .limit(1)
      return client ? { ...client, reference: req.reference, deliverableLabels } : null
    })

    // E-mail après le commit : un échec d'envoi n'annule pas le changement de statut.
    if (notification && notification.deliverableLabels.length > 0) {
      await notifyDeliverableAvailable({
        to: notification.email,
        name: notification.name,
        requestPublicId: input.id,
        reference: notification.reference,
        documentTypeName: notification.documentTypeName,
        labels: notification.deliverableLabels,
        message: input.message,
      })
    } else if (notification) {
      await notifyRequestStatusChanged({
        to: notification.email,
        name: notification.name,
        requestPublicId: input.id,
        reference: notification.reference,
        documentTypeName: notification.documentTypeName,
        status: input.status,
        message: input.message,
      })
    }

    revalidatePath(`/admin/demandes/${input.id}`)
    revalidatePath("/admin")
    revalidatePath("/dashboard")
    revalidatePath(`/dashboard/demandes/${input.id}`)
    return undefined
  })
}

const assignSchema = z.object({
  id: publicIdSchema,
  assignedToId: z.string().min(1).max(100).nullable(),
})

export async function adminAssignRequest(id: string, assignedToId: string | null): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireStaff()
    const input = assignSchema.parse({ id, assignedToId })

    await db.transaction(async (tx) => {
      const [req] = await tx.select().from(request).where(eq(request.publicId, input.id)).limit(1).for("update")
      if (!req || !canStaffAccessRequest(me, req)) throw new ActionError("Demande introuvable")
      if (req.assignedTo === input.assignedToId) return
      if (!canStaffAssign(me, input.assignedToId)) {
        throw new ActionError("Un agent ne peut prendre une demande que pour lui-même ou la remettre dans la file")
      }

      let assigneeName = "Non assigné"
      if (input.assignedToId) {
        const [assignee] = await tx
          .select({ id: user.id, name: user.name, role: user.role })
          .from(user)
          .where(eq(user.id, input.assignedToId))
          .limit(1)
        if (!assignee || !isStaff(assignee.role)) throw new ActionError("Agent désigné introuvable")
        assigneeName = assignee.name
      }

      await tx
        .update(request)
        .set({ assignedTo: input.assignedToId, updatedAt: new Date() })
        .where(eq(request.id, req.id))

      await tx.insert(requestEvent).values({
        requestId: req.id,
        actorId: me.id,
        actorName: me.name,
        type: "assigned",
        message: input.assignedToId ? `Assignée à ${assigneeName}` : "Demande désassignée",
      })

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "REQUEST_ASSIGNED",
          entityType: "request",
          entityId: req.id,
          details: { reference: req.reference, from: req.assignedTo, to: input.assignedToId },
        },
        tx
      )
    })

    revalidatePath(`/admin/demandes/${input.id}`)
    revalidatePath("/admin")
    revalidatePath("/dashboard")
    return undefined
  })
}

// ---------------------------------------------------------------------------
// Utilisateurs
// ---------------------------------------------------------------------------

const updateRoleSchema = z.object({
  userId: z.string().min(1).max(100),
  newRole: z.enum(ROLES as [string, ...string[]], { error: "Rôle inconnu" }),
})

export async function adminUpdateUserRole(userId: string, newRole: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = updateRoleSchema.parse({ userId, newRole })

    if (input.userId === me.id) throw new ActionError("Vous ne pouvez pas modifier votre propre rôle")

    await db.transaction(async (tx) => {
      const [target] = await tx
        .select({ id: user.id, email: user.email, role: user.role })
        .from(user)
        .where(eq(user.id, input.userId))
        .limit(1)
      if (!target) throw new ActionError("Utilisateur introuvable")
      if (target.role === input.newRole) return

      await tx.update(user).set({ role: input.newRole, updatedAt: new Date() }).where(eq(user.id, input.userId))

      // Un ancien membre du personnel ne garde pas ses demandes assignées.
      if (!isStaff(input.newRole)) {
        await tx
          .update(request)
          .set({ assignedTo: null, updatedAt: new Date() })
          .where(eq(request.assignedTo, input.userId))
      }

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "USER_ROLE_CHANGED",
          entityType: "user",
          entityId: input.userId,
          details: { email: target.email, from: target.role, to: input.newRole },
        },
        tx
      )
    })

    revalidatePath("/admin/utilisateurs")
    revalidatePath("/admin")
    return undefined
  })
}

// ---------------------------------------------------------------------------
// Démarches
// ---------------------------------------------------------------------------

const documentTypeSchema = z.object({
  name: z.string().trim().min(1, "Le nom est obligatoire").max(200, "Nom trop long"),
  slug: z
    .string()
    .trim()
    .max(100, "Slug trop long")
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Le slug ne doit contenir que des lettres minuscules, chiffres et tirets"),
  description: z.string().trim().max(2000, "Description trop longue").optional(),
  categoryId: idSchema.nullable().optional(),
  price: z
    .number({ error: "Prix invalide" })
    .int("Le prix doit être un nombre entier (XOF)")
    .min(0, "Le prix doit être positif ou nul")
    .max(100_000_000, "Prix trop élevé"),
  active: z.boolean(),
})

type DocumentTypeInput = z.input<typeof documentTypeSchema>

// Modification : le prix ne se change plus ici mais dans les formules (lot D) ; la colonne
// `price` n'est plus que le prix d'appel recalculé par `adminSaveOffers`.
const documentTypeUpdateSchema = documentTypeSchema.omit({ price: true })
type DocumentTypeUpdateInput = z.input<typeof documentTypeUpdateSchema>

export async function adminCreateDocumentType(rawInput: DocumentTypeInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = documentTypeSchema.parse(rawInput)

    const inserted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: documentType.id })
        .from(documentType)
        .where(eq(documentType.slug, input.slug))
        .limit(1)
      if (existing) throw new ActionError(`Le slug "${input.slug}" est déjà utilisé par une autre démarche.`)
      const category = input.categoryId ? await resolveCategory("document_type", input.categoryId, tx) : null

      const [row] = await tx
        .insert(documentType)
        .values({
          name: input.name,
          slug: input.slug,
          description: input.description || null,
          category: category?.name ?? null,
          categoryId: category?.id ?? null,
          price: input.price,
          active: input.active,
          createdBy: me.id,
        })
        .returning({ id: documentType.id, publicId: documentType.publicId })

      // Première formule « Standard » au prix saisi (honoraires), à détailler ensuite dans
      // « Formules et tarifs ».
      await tx
        .insert(documentOffer)
        .values({ documentTypeId: row.id, key: "standard", name: "Standard", price: input.price, highlight: true })

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "DOCUMENT_TYPE_CREATED",
          entityType: "document_type",
          entityId: row.id,
          details: { slug: input.slug, price: input.price, active: input.active },
        },
        tx
      )
      return row
    })

    revalidatePath("/admin/demarches")
    revalidatePath("/dashboard/nouvelle-demande")
    revalidatePath("/")
    return { id: inserted.publicId }
  })
}

export async function adminUpdateDocumentType(id: string, rawInput: DocumentTypeUpdateInput): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const publicId = publicIdSchema.parse(id)
    const input = documentTypeUpdateSchema.parse(rawInput)

    const previousSlug = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(documentType).where(eq(documentType.publicId, publicId)).limit(1)
      if (!current) throw new ActionError("Démarche introuvable")
      const typeId = current.id

      const [other] = await tx
        .select({ id: documentType.id })
        .from(documentType)
        .where(and(eq(documentType.slug, input.slug), ne(documentType.id, typeId)))
        .limit(1)
      if (other) throw new ActionError(`Le slug "${input.slug}" est déjà utilisé par une autre démarche.`)
      const category = input.categoryId ? await resolveCategory("document_type", input.categoryId, tx) : null

      await tx
        .update(documentType)
        .set({
          name: input.name,
          slug: input.slug,
          description: input.description || null,
          category: category?.name ?? null,
          categoryId: category?.id ?? null,
          active: input.active,
          updatedAt: new Date(),
        })
        .where(eq(documentType.id, typeId))

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "DOCUMENT_TYPE_UPDATED",
          entityType: "document_type",
          entityId: typeId,
          details: {
            before: { slug: current.slug, active: current.active, name: current.name },
            after: { slug: input.slug, active: input.active, name: input.name },
          },
        },
        tx
      )
      return current.slug
    })

    revalidatePath("/admin/demarches")
    revalidatePath(`/services/${previousSlug}`)
    revalidatePath(`/services/${input.slug}`)
    revalidatePath("/dashboard/nouvelle-demande")
    revalidatePath("/")
    return undefined
  })
}

const setDocumentTypeActiveSchema = z.object({ id: publicIdSchema, active: z.boolean({ error: "Statut invalide" }) })

/** Active ou désactive une démarche (interrupteur de la liste, après confirmation). */
export async function adminSetDocumentTypeActive(id: string, active: boolean): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = setDocumentTypeActiveSchema.parse({ id, active })

    const slug = await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ id: documentType.id, slug: documentType.slug, active: documentType.active })
        .from(documentType)
        .where(eq(documentType.publicId, input.id))
        .limit(1)
      if (!current) throw new ActionError("Démarche introuvable")
      if (current.active === input.active) return current.slug

      await tx
        .update(documentType)
        .set({ active: input.active, updatedAt: new Date() })
        .where(eq(documentType.id, current.id))

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "DOCUMENT_TYPE_UPDATED",
          entityType: "document_type",
          entityId: current.id,
          details: { before: { active: current.active }, after: { active: input.active } },
        },
        tx
      )
      return current.slug
    })

    revalidatePath("/admin/demarches")
    revalidatePath(`/services/${slug}`)
    revalidatePath("/dashboard/nouvelle-demande")
    revalidatePath("/")
    return undefined
  })
}

// Le questionnaire d'une démarche (étapes, blocs, champs) : voir app/actions/questionnaire.ts.
