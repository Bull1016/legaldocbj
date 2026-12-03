"use server"

import { db } from "@/lib/db"
import { company, request, requestValue, requestEvent, documentField, documentType } from "@/lib/db/schema"
import { requireUser } from "@/lib/session"
import { and, eq, inArray } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { randomBytes } from "node:crypto"
import { z } from "zod"
import { getOwnedBlobPathname, verifyUploadedBlob } from "@/lib/uploads"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"
import { startRequestPayment } from "@/lib/fedapay"
import { del } from "@vercel/blob"
import { logger } from "@/lib/logger"

function generateReference() {
  const y = new Date().getFullYear()
  const rand = randomBytes(5).toString("hex").toUpperCase()
  return `LDB-${y}-${rand}`
}

const submittedValueSchema = z.object({
  fieldId: z.number().int().positive(),
  value: z.string().max(5000).nullish(),
  fileUrl: z.url().max(2048).nullish(),
  fileName: z.string().max(255).nullish(),
})

const createRequestSchema = z.object({
  documentTypeId: z.number().int().positive(),
  companyId: z.number().int().positive().nullish(),
  values: z.array(submittedValueSchema).max(100),
  submit: z.boolean(),
})

type ValueRow = { fieldId: number; fieldKey: string; value: string | null; fileUrl: string | null; fileName: string | null }

/**
 * Valide les valeurs envoyées contre les champs actifs de la démarche.
 * `knownFiles` : pièces déjà enregistrées pour cette demande (réutilisables telles quelles).
 */
async function buildValueRows(
  userId: string,
  documentTypeId: number,
  values: z.infer<typeof submittedValueSchema>[],
  submit: boolean,
  knownFiles: Map<number, { fileUrl: string; fileName: string | null }> = new Map()
) {
  const fields = await db
    .select()
    .from(documentField)
    .where(and(eq(documentField.documentTypeId, documentTypeId), eq(documentField.archived, false)))
  const fieldsById = new Map(fields.map((f) => [f.id, f]))

  // Only keep values for fields that really belong to this document type;
  // fieldKey comes from the database, never from the client.
  const seen = new Set<number>()
  const rows: ValueRow[] = []
  for (const v of values) {
    const field = fieldsById.get(v.fieldId)
    if (!field) throw new ActionError("Champ inconnu pour cette démarche")
    if (seen.has(field.id)) throw new ActionError("Champ en double")
    seen.add(field.id)

    if (field.fieldType === "file") {
      if (!v.fileUrl) continue
      const known = knownFiles.get(field.id)
      if (known && known.fileUrl === v.fileUrl) {
        rows.push({ fieldId: field.id, fieldKey: field.fieldKey, value: null, fileUrl: known.fileUrl, fileName: known.fileName })
        continue
      }
      if (!getOwnedBlobPathname(v.fileUrl, userId)) throw new ActionError("Pièce jointe non autorisée")
      const check = await verifyUploadedBlob(v.fileUrl)
      if (!check.ok) throw new ActionError(`${field.label} : ${check.error}`)
      rows.push({
        fieldId: field.id,
        fieldKey: field.fieldKey,
        value: null,
        fileUrl: v.fileUrl,
        fileName: v.fileName?.trim() || "document",
      })
    } else {
      const value = v.value?.trim()
      if (!value) continue
      if (field.fieldType === "select" && !(field.options ?? []).includes(value)) {
        throw new ActionError(`${field.label} : valeur non proposée`)
      }
      rows.push({ fieldId: field.id, fieldKey: field.fieldKey, value, fileUrl: null, fileName: null })
    }
  }

  if (submit) {
    for (const f of fields) {
      if (f.required && !rows.some((r) => r.fieldId === f.id)) {
        throw new ActionError(`Le champ "${f.label}" est obligatoire`)
      }
    }
  }
  return rows
}

type SubmitOutcome = { paymentUrl?: string; paymentError?: string }

/**
 * Soumission d'une demande (dans une transaction ouverte). Une démarche payante
 * jamais payée reste en brouillon : elle sera soumise au paiement.
 */
async function submitInTx(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  req: typeof request.$inferSelect,
  price: number,
  actor: { id: string; name: string }
): Promise<{ needsPayment: boolean }> {
  if (req.status === "draft" && price > 0 && req.paymentStatus !== "paid") {
    return { needsPayment: true }
  }
  const updated = await tx
    .update(request)
    .set({ status: "submitted", updatedAt: new Date() })
    .where(and(eq(request.id, req.id), inArray(request.status, ["draft", "need_info"])))
    .returning({ id: request.id })
  if (updated.length === 0) throw new ActionError("Cette demande ne peut plus être soumise")
  await tx.insert(requestEvent).values({
    requestId: req.id,
    actorId: actor.id,
    actorName: actor.name,
    type: "submitted",
    message: req.status === "need_info" ? "Demande complétée et soumise à nouveau" : "Demande soumise",
  })
  return { needsPayment: false }
}

async function startPaymentOutcome(requestId: number, user: { id: string; email: string; name: string }): Promise<SubmitOutcome> {
  const payment = await startRequestPayment({ requestId, user })
  return payment.success ? { paymentUrl: payment.paymentUrl } : { paymentError: payment.error }
}

// Create a request for a document type and store submitted field values.
export async function createRequest(
  rawInput: unknown
): Promise<ActionResult<{ id: number; reference: string } & SubmitOutcome>> {
  return runAction(async () => {
    const user = await requireUser()
    const input = createRequestSchema.parse(rawInput)

    const [docType] = await db
      .select()
      .from(documentType)
      .where(and(eq(documentType.id, input.documentTypeId), eq(documentType.active, true)))
      .limit(1)
    if (!docType) throw new ActionError("Démarche introuvable")

    if (input.companyId) {
      const [owned] = await db
        .select({ id: company.id })
        .from(company)
        .where(and(eq(company.id, input.companyId), eq(company.userId, user.id)))
        .limit(1)
      if (!owned) throw new ActionError("Entreprise introuvable")
    }

    const rows = await buildValueRows(user.id, input.documentTypeId, input.values, input.submit)
    const paid = input.submit && docType.price > 0

    const reference = generateReference()
    const requestId = await db.transaction(async (tx) => {
      // Une collision de référence est rattrapée par runAction (contrainte d'unicité).
      const [created] = await tx
        .insert(request)
        .values({
          reference,
          userId: user.id,
          documentTypeId: input.documentTypeId,
          companyId: input.companyId ?? null,
          status: input.submit && !paid ? "submitted" : "draft",
        })
        .returning({ id: request.id })

      if (rows.length > 0) {
        await tx.insert(requestValue).values(rows.map((r) => ({ ...r, requestId: created.id })))
      }

      await tx.insert(requestEvent).values({
        requestId: created.id,
        actorId: user.id,
        actorName: user.name,
        type: input.submit && !paid ? "submitted" : "created",
        message: !input.submit ? "Brouillon créé" : paid ? "Demande créée, en attente de paiement" : "Demande soumise",
      })
      return created.id
    })

    const outcome = paid ? await startPaymentOutcome(requestId, user) : {}

    revalidatePath("/dashboard")
    return { id: requestId, reference, ...outcome }
  })
}

// Client submits a previously saved draft (or answers a "need_info" request).
export async function submitRequest(id: number): Promise<ActionResult<SubmitOutcome>> {
  return runAction(async () => {
    const user = await requireUser()
    const requestId = z.number().int().positive().parse(id)

    const { needsPayment } = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ req: request, price: documentType.price })
        .from(request)
        .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
        .where(and(eq(request.id, requestId), eq(request.userId, user.id)))
        .limit(1)
      if (!row) throw new ActionError("Demande introuvable")
      if (row.req.status !== "draft" && row.req.status !== "need_info") {
        throw new ActionError("Cette demande ne peut plus être soumise")
      }

      // Revalider les champs obligatoires au moment de la soumission.
      const [fields, values] = await Promise.all([
        tx
          .select()
          .from(documentField)
          .where(and(eq(documentField.documentTypeId, row.req.documentTypeId), eq(documentField.archived, false))),
        tx.select({ fieldId: requestValue.fieldId }).from(requestValue).where(eq(requestValue.requestId, requestId)),
      ])
      const filled = new Set(values.map((v) => v.fieldId))
      const missing = fields.find((f) => f.required && !filled.has(f.id))
      if (missing) throw new ActionError(`Le champ "${missing.label}" est obligatoire`)

      return submitInTx(tx, row.req, row.price, user)
    })

    const outcome = needsPayment ? await startPaymentOutcome(requestId, user) : {}

    revalidatePath(`/dashboard/demandes/${requestId}`)
    revalidatePath("/dashboard")
    return outcome
  })
}

const updateRequestSchema = z.object({
  id: z.number().int().positive(),
  values: z.array(submittedValueSchema).max(100),
  submit: z.boolean(),
})

/** Modification d'un brouillon ou d'une demande en « Infos requises ». */
export async function updateRequest(rawInput: unknown): Promise<ActionResult<{ id: number } & SubmitOutcome>> {
  return runAction(async () => {
    const user = await requireUser()
    const input = updateRequestSchema.parse(rawInput)

    const [row] = await db
      .select({ req: request, price: documentType.price })
      .from(request)
      .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
      .where(and(eq(request.id, input.id), eq(request.userId, user.id)))
      .limit(1)
    if (!row) throw new ActionError("Demande introuvable")
    if (row.req.status !== "draft" && row.req.status !== "need_info") {
      throw new ActionError("Cette demande ne peut plus être modifiée")
    }

    const existing = await db.select().from(requestValue).where(eq(requestValue.requestId, input.id))
    const knownFiles = new Map(
      existing.flatMap((v) => (v.fileUrl ? [[v.fieldId, { fileUrl: v.fileUrl, fileName: v.fileName }] as const] : []))
    )
    const rows = await buildValueRows(user.id, row.req.documentTypeId, input.values, input.submit, knownFiles)

    const { needsPayment } = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(request).where(eq(request.id, input.id)).for("update")
      if (!current || (current.status !== "draft" && current.status !== "need_info")) {
        throw new ActionError("Cette demande ne peut plus être modifiée")
      }
      await tx.delete(requestValue).where(eq(requestValue.requestId, input.id))
      if (rows.length > 0) {
        await tx.insert(requestValue).values(rows.map((r) => ({ ...r, requestId: input.id })))
      }
      await tx.update(request).set({ updatedAt: new Date() }).where(eq(request.id, input.id))
      await tx.insert(requestEvent).values({
        requestId: input.id,
        actorId: user.id,
        actorName: user.name,
        type: "updated",
        message: "Informations de la demande modifiées",
      })
      return input.submit ? submitInTx(tx, current, row.price, user) : { needsPayment: false }
    })

    // Pièces remplacées : suppression best effort, après le commit.
    const keptUrls = new Set(rows.flatMap((r) => (r.fileUrl ? [r.fileUrl] : [])))
    const replaced = existing.flatMap((v) => (v.fileUrl && !keptUrls.has(v.fileUrl) ? [v.fileUrl] : []))
    if (replaced.length > 0) {
      await del(replaced).catch((error) => logger.warn("Suppression des anciennes pièces impossible", { requestId: input.id, error }))
    }

    const outcome = needsPayment ? await startPaymentOutcome(input.id, user) : {}

    revalidatePath(`/dashboard/demandes/${input.id}`)
    revalidatePath("/dashboard")
    return { id: input.id, ...outcome }
  })
}
