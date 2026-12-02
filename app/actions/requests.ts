"use server"

import { db } from "@/lib/db"
import { request, requestValue, requestEvent, documentField, documentType } from "@/lib/db/schema"
import { requireUser } from "@/lib/session"
import { and, eq, inArray } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { randomBytes } from "node:crypto"
import { z } from "zod"
import { getOwnedBlobPathname, verifyUploadedBlob } from "@/lib/uploads"
import { ActionError, runAction } from "@/lib/actions"
import type { ActionResult } from "@/lib/action-result"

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
  values: z.array(submittedValueSchema).max(100),
  submit: z.boolean(),
})

// Create a request for a document type and store submitted field values.
export async function createRequest(rawInput: unknown): Promise<ActionResult<{ id: number; reference: string }>> {
  return runAction(async () => {
  const user = await requireUser()
  const input = createRequestSchema.parse(rawInput)

  // Validate the document type exists and is active.
  const [docType] = await db
    .select()
    .from(documentType)
    .where(and(eq(documentType.id, input.documentTypeId), eq(documentType.active, true)))
    .limit(1)
  if (!docType) throw new ActionError("Démarche introuvable")

  const fields = await db
    .select()
    .from(documentField)
    .where(and(eq(documentField.documentTypeId, input.documentTypeId), eq(documentField.archived, false)))
  const fieldsById = new Map(fields.map((f) => [f.id, f]))

  // Only keep values for fields that really belong to this document type;
  // fieldKey comes from the database, never from the client.
  const seen = new Set<number>()
  const rows: { fieldId: number; fieldKey: string; value: string | null; fileUrl: string | null; fileName: string | null }[] = []
  for (const v of input.values) {
    const field = fieldsById.get(v.fieldId)
    if (!field) throw new ActionError("Champ inconnu pour cette démarche")
    if (seen.has(field.id)) throw new ActionError("Champ en double")
    seen.add(field.id)

    if (field.fieldType === "file") {
      if (!v.fileUrl) continue
      if (!getOwnedBlobPathname(v.fileUrl, user.id)) throw new ActionError("Pièce jointe non autorisée")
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
      rows.push({ fieldId: field.id, fieldKey: field.fieldKey, value, fileUrl: null, fileName: null })
    }
  }

  if (input.submit) {
    for (const f of fields) {
      if (f.required && !rows.some((r) => r.fieldId === f.id)) {
        throw new ActionError(`Le champ "${f.label}" est obligatoire`)
      }
    }
  }

  const reference = generateReference()
  const requestId = await db.transaction(async (tx) => {
    // Le Bénin n'aura pas 10^12 demandes par an, mais une collision ne doit pas
    // casser la création : la contrainte d'unicité est rattrapée par runAction.
    const [created] = await tx
      .insert(request)
      .values({
        reference,
        userId: user.id,
        documentTypeId: input.documentTypeId,
        status: input.submit ? "submitted" : "draft",
      })
      .returning({ id: request.id })

    if (rows.length > 0) {
      await tx.insert(requestValue).values(rows.map((r) => ({ ...r, requestId: created.id })))
    }

    await tx.insert(requestEvent).values({
      requestId: created.id,
      actorId: user.id,
      actorName: user.name,
      type: input.submit ? "submitted" : "created",
      message: input.submit ? "Demande soumise" : "Brouillon créé",
    })
    return created.id
  })

  revalidatePath("/dashboard")
  return { id: requestId, reference }
  })
}

// Client submits a previously saved draft (or answers a "need_info" request).
export async function submitRequest(id: number): Promise<ActionResult> {
  return runAction(async () => {
    const user = await requireUser()
    const requestId = z.number().int().positive().parse(id)

    await db.transaction(async (tx) => {
      const [req] = await tx
        .select()
        .from(request)
        .where(and(eq(request.id, requestId), eq(request.userId, user.id)))
        .limit(1)
      if (!req) throw new ActionError("Demande introuvable")
      if (req.status !== "draft" && req.status !== "need_info") {
        throw new ActionError("Cette demande ne peut plus être soumise")
      }

      // Revalider les champs obligatoires au moment de la soumission.
      const [fields, values] = await Promise.all([
        tx
          .select()
          .from(documentField)
          .where(and(eq(documentField.documentTypeId, req.documentTypeId), eq(documentField.archived, false))),
        tx.select({ fieldId: requestValue.fieldId }).from(requestValue).where(eq(requestValue.requestId, requestId)),
      ])
      const filled = new Set(values.map((v) => v.fieldId))
      const missing = fields.find((f) => f.required && !filled.has(f.id))
      if (missing) throw new ActionError(`Le champ "${missing.label}" est obligatoire`)

      const updated = await tx
        .update(request)
        .set({ status: "submitted", updatedAt: new Date() })
        .where(and(eq(request.id, requestId), inArray(request.status, ["draft", "need_info"])))
        .returning({ id: request.id })
      if (updated.length === 0) throw new ActionError("Cette demande ne peut plus être soumise")

      await tx.insert(requestEvent).values({
        requestId,
        actorId: user.id,
        actorName: user.name,
        type: "submitted",
        message: req.status === "need_info" ? "Demande complétée et soumise à nouveau" : "Demande soumise",
      })
    })

    revalidatePath(`/dashboard/demandes/${requestId}`)
    revalidatePath("/dashboard")
    return undefined
  })
}
