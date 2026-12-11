"use server"

import { eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { documentType, teamMember, testimonial } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { createAuditLog } from "@/lib/audit"
import { requireAdmin } from "@/lib/authz"
import { publicIdSchema } from "@/lib/public-id"
import { serviceContentSchema, type ServiceContentInput } from "@/lib/service-content"
import {
  teamMemberInputSchema,
  testimonialInputSchema,
  type TeamMemberInput,
  type TestimonialInput,
} from "@/lib/trust-rules"

// Lot F : contenu des pages démarches (F2), témoignages et équipe (F3). Réservé aux admins.

function revalidatePublicPages(slug?: string) {
  revalidatePath("/")
  revalidatePath("/services")
  revalidatePath("/a-propos")
  revalidatePath("/sitemap.xml")
  if (slug) revalidatePath(`/services/${slug}`)
}

// ---------------------------------------------------------------------------
// Contenu d'une page démarche
// ---------------------------------------------------------------------------

export async function adminSaveServiceContent(id: string, rawInput: ServiceContentInput): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const publicId = publicIdSchema.parse(id)
    const input = serviceContentSchema.parse(rawInput)

    const slug = await db.transaction(async (tx) => {
      const [current] = await tx
        .select({ id: documentType.id, slug: documentType.slug })
        .from(documentType)
        .where(eq(documentType.publicId, publicId))
        .limit(1)
      if (!current) throw new ActionError("Démarche introuvable")

      await tx
        .update(documentType)
        .set({ ...input, updatedAt: new Date() })
        .where(eq(documentType.id, current.id))

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "DOCUMENT_TYPE_CONTENT_UPDATED",
          entityType: "document_type",
          entityId: current.id,
          details: {
            slug: current.slug,
            includes: input.includes.length,
            steps: input.steps.length,
            faq: input.faq.length,
            seo: Boolean(input.seoTitle || input.seoDescription),
          },
        },
        tx
      )
      return current.slug
    })

    revalidatePath("/admin/demarches")
    revalidatePublicPages(slug)
    return undefined
  })
}

// ---------------------------------------------------------------------------
// Témoignages (réels, avec consentement)
// ---------------------------------------------------------------------------

export async function adminSaveTestimonial(rawInput: TestimonialInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = testimonialInputSchema.parse(rawInput)

    const saved = await db.transaction(async (tx) => {
      let documentTypeId: number | null = null
      if (input.documentTypeId) {
        const [docType] = await tx
          .select({ id: documentType.id })
          .from(documentType)
          .where(eq(documentType.publicId, input.documentTypeId))
          .limit(1)
        if (!docType) throw new ActionError("Démarche introuvable")
        documentTypeId = docType.id
      }

      const values = {
        authorName: input.authorName,
        authorDetail: input.authorDetail,
        content: input.content,
        documentTypeId,
        consentAt: new Date(`${input.consentAt}T00:00:00Z`),
        consentProof: input.consentProof,
        published: input.published,
        sortOrder: input.sortOrder,
      }

      let row: { id: number; publicId: string }
      if (input.id) {
        const [updated] = await tx
          .update(testimonial)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(testimonial.publicId, input.id))
          .returning({ id: testimonial.id, publicId: testimonial.publicId })
        if (!updated) throw new ActionError("Témoignage introuvable")
        row = updated
      } else {
        const [inserted] = await tx
          .insert(testimonial)
          .values({ ...values, createdBy: me.id })
          .returning({ id: testimonial.id, publicId: testimonial.publicId })
        row = inserted
      }

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: input.id ? "TESTIMONIAL_UPDATED" : "TESTIMONIAL_CREATED",
          entityType: "testimonial",
          entityId: row.id,
          details: { published: input.published, consentAt: input.consentAt },
        },
        tx
      )
      return row
    })

    revalidatePath("/admin/confiance")
    revalidatePublicPages()
    return { id: saved.publicId }
  })
}

/** Suppression définitive (retrait du consentement de l'auteur, par exemple). */
export async function adminDeleteTestimonial(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const publicId = publicIdSchema.parse(id)

    await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(testimonial)
        .where(eq(testimonial.publicId, publicId))
        .returning({ id: testimonial.id, authorName: testimonial.authorName })
      if (!deleted) throw new ActionError("Témoignage introuvable")
      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "TESTIMONIAL_DELETED",
          entityType: "testimonial",
          entityId: deleted.id,
          details: { authorName: deleted.authorName },
        },
        tx
      )
    })

    revalidatePath("/admin/confiance")
    revalidatePublicPages()
    return undefined
  })
}

// ---------------------------------------------------------------------------
// Équipe (« Qui sommes-nous »)
// ---------------------------------------------------------------------------

export async function adminSaveTeamMember(rawInput: TeamMemberInput): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const me = await requireAdmin()
    const input = teamMemberInputSchema.parse(rawInput)

    const saved = await db.transaction(async (tx) => {
      const values = {
        name: input.name,
        title: input.title,
        credentials: input.credentials,
        bio: input.bio,
        published: input.published,
        sortOrder: input.sortOrder,
      }
      let row: { id: number; publicId: string }
      if (input.id) {
        const [updated] = await tx
          .update(teamMember)
          .set({ ...values, updatedAt: new Date() })
          .where(eq(teamMember.publicId, input.id))
          .returning({ id: teamMember.id, publicId: teamMember.publicId })
        if (!updated) throw new ActionError("Membre de l'équipe introuvable")
        row = updated
      } else {
        const [inserted] = await tx
          .insert(teamMember)
          .values(values)
          .returning({ id: teamMember.id, publicId: teamMember.publicId })
        row = inserted
      }
      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: input.id ? "TEAM_MEMBER_UPDATED" : "TEAM_MEMBER_CREATED",
          entityType: "team_member",
          entityId: row.id,
          details: { name: input.name, published: input.published },
        },
        tx
      )
      return row
    })

    revalidatePath("/admin/confiance")
    revalidatePublicPages()
    return { id: saved.publicId }
  })
}

export async function adminDeleteTeamMember(id: string): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const publicId = publicIdSchema.parse(id)

    await db.transaction(async (tx) => {
      const [deleted] = await tx
        .delete(teamMember)
        .where(eq(teamMember.publicId, publicId))
        .returning({ id: teamMember.id, name: teamMember.name })
      if (!deleted) throw new ActionError("Membre de l'équipe introuvable")
      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "TEAM_MEMBER_DELETED",
          entityType: "team_member",
          entityId: deleted.id,
          details: { name: deleted.name },
        },
        tx
      )
    })

    revalidatePath("/admin/confiance")
    revalidatePublicPages()
    return undefined
  })
}
