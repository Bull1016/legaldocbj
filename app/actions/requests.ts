"use server"

import { db } from "@/lib/db"
import { request, requestValue, requestEvent, documentField, documentType } from "@/lib/db/schema"
import { requireUser } from "@/lib/session"
import { and, asc, desc, eq } from "drizzle-orm"
import { revalidatePath } from "next/cache"
import { randomBytes } from "node:crypto"
import { z } from "zod"
import { getOwnedBlobPathname, verifyUploadedBlob } from "@/lib/uploads"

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
export async function createRequest(rawInput: unknown): Promise<{ id: number; reference: string }> {
  const user = await requireUser()
  const parsed = createRequestSchema.safeParse(rawInput)
  if (!parsed.success) throw new Error("Données de la demande invalides")
  const input = parsed.data

  // Validate the document type exists and is active.
  const [docType] = await db
    .select()
    .from(documentType)
    .where(and(eq(documentType.id, input.documentTypeId), eq(documentType.active, true)))
    .limit(1)
  if (!docType) throw new Error("Démarche introuvable")

  const fields = await db
    .select()
    .from(documentField)
    .where(eq(documentField.documentTypeId, input.documentTypeId))
  const fieldsById = new Map(fields.map((f) => [f.id, f]))

  // Only keep values for fields that really belong to this document type;
  // fieldKey comes from the database, never from the client.
  const seen = new Set<number>()
  const rows: { fieldId: number; fieldKey: string; value: string | null; fileUrl: string | null; fileName: string | null }[] = []
  for (const v of input.values) {
    const field = fieldsById.get(v.fieldId)
    if (!field) throw new Error("Champ inconnu pour cette démarche")
    if (seen.has(field.id)) throw new Error("Champ en double")
    seen.add(field.id)

    if (field.fieldType === "file") {
      if (!v.fileUrl) continue
      if (!getOwnedBlobPathname(v.fileUrl, user.id)) throw new Error("Pièce jointe non autorisée")
      const check = await verifyUploadedBlob(v.fileUrl)
      if (!check.ok) throw new Error(`${field.label} : ${check.error}`)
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
        throw new Error(`Le champ "${f.label}" est obligatoire`)
      }
    }
  }

  const reference = generateReference()
  const requestId = await db.transaction(async (tx) => {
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

  const [docType] = await db.select().from(documentType).where(eq(documentType.id, req.documentTypeId)).limit(1)
  const values = await db.select().from(requestValue).where(eq(requestValue.requestId, id))
  const events = await db
    .select()
    .from(requestEvent)
    .where(eq(requestEvent.requestId, id))
    .orderBy(desc(requestEvent.createdAt))

  return { request: req, documentType: docType, values, events }
}

// Client submits a previously saved draft.
export async function submitRequest(id: number) {
  const user = await requireUser()
  const [req] = await db
    .select()
    .from(request)
    .where(and(eq(request.id, id), eq(request.userId, user.id)))
    .limit(1)
  if (!req) throw new Error("Demande introuvable")
  if (req.status !== "draft" && req.status !== "need_info") throw new Error("Cette demande ne peut plus être soumise")

  await db.update(request).set({ status: "submitted", updatedAt: new Date() }).where(eq(request.id, id))
  await db.insert(requestEvent).values({
    requestId: id,
    actorId: user.id,
    actorName: user.name,
    type: "submitted",
    message: "Demande soumise",
  })
  revalidatePath(`/dashboard/demandes/${id}`)
  revalidatePath("/dashboard")
}

// Load fields for the request form (used by the new-request page).
export async function getFieldsForForm(documentTypeId: number) {
  return db
    .select()
    .from(documentField)
    .where(eq(documentField.documentTypeId, documentTypeId))
    .orderBy(asc(documentField.sortOrder), asc(documentField.id))
}
