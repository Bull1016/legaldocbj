"use server"

import { and, eq, inArray, notInArray } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { db } from "@/lib/db"
import { documentFee, documentOffer, documentOption, documentType, request } from "@/lib/db/schema"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { createAuditLog } from "@/lib/audit"
import { requireAdmin } from "@/lib/authz"
import { publicIdSchema } from "@/lib/public-id"
import { offersPayloadSchema } from "@/lib/offer-rules"
import { startingPrice } from "@/lib/pricing"

/**
 * Enregistre les formules (avec leurs frais légaux) et les options d'une démarche (lot D).
 * Mise à jour par clé : une formule retirée est supprimée si aucune demande ne l'a choisie,
 * archivée sinon. Les frais et les options sont réécrits : les demandes en gardent une copie
 * figée. Le prix d'appel de la démarche (`document_type.price`) est recalculé.
 */
export async function adminSaveOffers(documentTypeId: string, payload: unknown): Promise<ActionResult> {
  return runAction(async () => {
    const me = await requireAdmin()
    const typePublicId = publicIdSchema.parse(documentTypeId)
    const input = offersPayloadSchema.parse(payload)

    const slug = await db.transaction(async (tx) => {
      const [docType] = await tx
        .select({ id: documentType.id, slug: documentType.slug, price: documentType.price })
        .from(documentType)
        .where(eq(documentType.publicId, typePublicId))
        .limit(1)
        .for("update")
      if (!docType) throw new ActionError("Démarche introuvable")
      const typeId = docType.id
      const now = new Date()

      const existing = await tx
        .select({ id: documentOffer.id, key: documentOffer.key })
        .from(documentOffer)
        .where(and(eq(documentOffer.documentTypeId, typeId), eq(documentOffer.archived, false)))
      const existingByKey = new Map(existing.map((o) => [o.key, o.id]))

      const keptIds: number[] = []
      for (const [index, offer] of input.offers.entries()) {
        const values = {
          name: offer.name,
          description: offer.description,
          price: offer.price,
          features: offer.features,
          delayLabel: offer.delayLabel,
          highlight: offer.highlight,
          active: offer.active,
          includedFromPlan: offer.includedFromPlan,
          sortOrder: index * 10,
          updatedAt: now,
        }
        const currentId = existingByKey.get(offer.key)
        let offerId: number
        if (currentId) {
          await tx.update(documentOffer).set(values).where(eq(documentOffer.id, currentId))
          offerId = currentId
        } else {
          const [created] = await tx
            .insert(documentOffer)
            .values({ ...values, documentTypeId: typeId, key: offer.key })
            .returning({ id: documentOffer.id })
          offerId = created.id
        }
        keptIds.push(offerId)
        await tx.delete(documentFee).where(eq(documentFee.offerId, offerId))
        if (offer.fees.length > 0) {
          await tx
            .insert(documentFee)
            .values(offer.fees.map((f, i) => ({ offerId, label: f.label, amount: f.amount, payee: f.payee, sortOrder: i * 10 })))
        }
      }

      // Formules retirées : archivées si une demande les a choisies, supprimées sinon.
      const removed = existing.filter((o) => !keptIds.includes(o.id)).map((o) => o.id)
      let archived = 0
      if (removed.length > 0) {
        const used = await tx
          .selectDistinct({ offerId: request.offerId })
          .from(request)
          .where(inArray(request.offerId, removed))
        const usedIds = used.flatMap((u) => (u.offerId === null ? [] : [u.offerId]))
        if (usedIds.length > 0) {
          await tx
            .update(documentOffer)
            .set({ archived: true, active: false, highlight: false, updatedAt: now })
            .where(inArray(documentOffer.id, usedIds))
          archived = usedIds.length
        }
        const deletable = removed.filter((id) => !usedIds.includes(id))
        if (deletable.length > 0) await tx.delete(documentOffer).where(inArray(documentOffer.id, deletable))
      }

      // Options : réécrites par clé (les demandes en gardent la copie).
      const optionKeys = input.options.map((o) => o.key)
      await tx
        .delete(documentOption)
        .where(
          and(
            eq(documentOption.documentTypeId, typeId),
            optionKeys.length > 0 ? notInArray(documentOption.key, optionKeys) : undefined
          )
        )
      for (const [index, option] of input.options.entries()) {
        const values = {
          name: option.name,
          description: option.description,
          price: option.price,
          offerKeys: option.offerKeys,
          active: option.active,
          sortOrder: index * 10,
          updatedAt: now,
        }
        await tx
          .insert(documentOption)
          .values({ ...values, documentTypeId: typeId, key: option.key })
          .onConflictDoUpdate({ target: [documentOption.documentTypeId, documentOption.key], set: values })
      }

      const price = startingPrice({ offers: input.offers.filter((o) => o.active) }) ?? 0
      await tx.update(documentType).set({ price, updatedAt: now }).where(eq(documentType.id, typeId))

      await createAuditLog(
        {
          actorId: me.id,
          actorName: me.name,
          actorRole: me.role,
          action: "DOCUMENT_OFFERS_UPDATED",
          entityType: "document_type",
          entityId: typeId,
          details: {
            offers: input.offers.map((o) => ({
              key: o.key,
              price: o.price,
              fees: o.fees.reduce((s, f) => s + f.amount, 0),
              active: o.active,
              includedFromPlan: o.includedFromPlan,
            })),
            options: input.options.map((o) => ({ key: o.key, price: o.price, active: o.active })),
            archived,
            startingPrice: { before: docType.price, after: price },
          },
        },
        tx
      )
      return docType.slug
    })

    revalidatePath("/admin/demarches")
    revalidatePath(`/admin/demarches/${typePublicId}/formules`)
    revalidatePath(`/services/${slug}`)
    revalidatePath("/dashboard/nouvelle-demande")
    revalidatePath("/")
    return undefined
  })
}
