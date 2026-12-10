"use server"

import { db } from "@/lib/db"
import { company, request, requestValue, requestEvent, documentType } from "@/lib/db/schema"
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
import { publicIdSchema } from "@/lib/public-id"
import { loadFormDefinition } from "@/lib/questionnaire"
import { validateAnswers } from "@/lib/request-schema"
import type { Answers, FormDefinition } from "@/lib/form-logic"

function generateReference() {
  const y = new Date().getFullYear()
  const rand = randomBytes(5).toString("hex").toUpperCase()
  return `LDB-${y}-${rand}`
}

const MAX_GROUP_ITEMS = 50

const submittedValueSchema = z.object({
  fieldId: z.number().int().positive(),
  /** Rang de l'élément pour un champ de bloc répétable ; absent hors bloc. */
  itemIndex: z.number().int().min(0).max(MAX_GROUP_ITEMS - 1).nullish(),
  value: z.string().max(10_000).nullish(),
  fileUrl: z.url().max(2048).nullish(),
  fileName: z.string().max(255).nullish(),
})

const groupCountSchema = z.object({
  groupId: z.number().int().positive(),
  count: z.number().int().min(0).max(MAX_GROUP_ITEMS),
})

const answersInputSchema = {
  values: z.array(submittedValueSchema).max(1000),
  /** Nombre d'éléments de chaque bloc répétable. */
  groupCounts: z.array(groupCountSchema).max(50).default([]),
  /** Étape où se trouve le client (reprise du brouillon). */
  stepId: z.number().int().positive().nullish(),
}

const createRequestSchema = z.object({
  documentTypeId: publicIdSchema,
  companyId: publicIdSchema.nullish(),
  ...answersInputSchema,
  submit: z.boolean(),
})

const updateRequestSchema = z.object({
  id: publicIdSchema,
  ...answersInputSchema,
  submit: z.boolean(),
})

const saveDraftStepSchema = z.object({
  /** Absent tant que le brouillon n'existe pas : il est alors créé. */
  id: publicIdSchema.nullish(),
  documentTypeId: publicIdSchema,
  companyId: publicIdSchema.nullish(),
  ...answersInputSchema,
})

type AnswersInput = {
  values: z.infer<typeof submittedValueSchema>[]
  groupCounts: z.infer<typeof groupCountSchema>[]
}

type ValueRow = {
  fieldId: number
  fieldKey: string
  itemIndex: number | null
  value: string | null
  fileUrl: string | null
  fileName: string | null
}

/**
 * Transforme les valeurs envoyées en réponses structurées, en refusant tout ce qui ne
 * correspond pas au questionnaire actif : champ d'une autre démarche ou archivé, rang
 * d'élément hors bloc ou hors limites, bloc inconnu, doublon.
 */
function toAnswers(def: FormDefinition, input: AnswersInput) {
  const fieldsById = new Map(def.fields.map((f) => [f.id, f]))
  const groupsById = new Map(def.groups.map((g) => [g.id, g]))

  const counts = new Map<number, number>()
  for (const { groupId, count } of input.groupCounts) {
    const group = groupsById.get(groupId)
    if (!group) throw new ActionError("Bloc inconnu pour cette démarche")
    if (counts.has(groupId)) throw new ActionError("Bloc en double")
    if (count > group.maxItems) throw new ActionError(`${group.label} : ${group.maxItems} au maximum`)
    counts.set(groupId, count)
  }

  const answers: Answers = { values: {}, groups: {} }
  const fileNames = new Map<string, string | null>()
  const seen = new Set<string>()

  for (const v of input.values) {
    const field = fieldsById.get(v.fieldId)
    if (!field) throw new ActionError("Champ inconnu pour cette démarche")
    const group = field.groupId !== null ? groupsById.get(field.groupId) : undefined
    const itemIndex = v.itemIndex ?? null
    if (group ? itemIndex === null : itemIndex !== null) throw new ActionError("Emplacement de réponse invalide")

    const slot = `${field.id}:${itemIndex ?? ""}`
    if (seen.has(slot)) throw new ActionError("Champ en double")
    seen.add(slot)

    const raw = field.type === "file" ? (v.fileUrl ?? "") : (v.value ?? "")
    if (field.type === "file" && v.fileUrl) fileNames.set(v.fileUrl, v.fileName?.trim() || null)

    if (!group) {
      answers.values[field.key] = raw
      continue
    }
    const items = (answers.groups[group.key] ??= [])
    while (items.length <= itemIndex!) items.push({})
    items[itemIndex!][field.key] = raw
  }

  for (const group of def.groups) {
    const items = (answers.groups[group.key] ??= [])
    const declared = input.groupCounts.find((c) => c.groupId === group.id)?.count
    if (declared !== undefined) {
      if (items.length > declared) throw new ActionError("Élément de bloc hors limites")
      while (items.length < declared) items.push({})
    }
    if (items.length > group.maxItems) throw new ActionError(`${group.label} : ${group.maxItems} au maximum`)
  }

  return { answers, fileNames }
}

/**
 * Valide les réponses contre le questionnaire actif (formats, conditions, blocs, champs
 * obligatoires si `submit`) puis vérifie les pièces jointes. Les champs masqués par une
 * condition sont écartés : jamais enregistrés.
 * `knownFiles` : pièces déjà enregistrées pour cette demande (réutilisables telles quelles).
 */
async function buildValueRows(
  userId: string,
  def: FormDefinition,
  input: AnswersInput,
  submit: boolean,
  knownFiles: Map<string, string | null> = new Map()
): Promise<ValueRow[]> {
  const { answers, fileNames } = toAnswers(def, input)
  const result = validateAnswers(def, answers, { mode: submit ? "submit" : "draft" })
  const firstError = Object.values(result.errors)[0]
  if (firstError) throw new ActionError(firstError)

  const rows: ValueRow[] = []
  for (const { field, itemIndex, value } of result.values) {
    if (field.type !== "file") {
      rows.push({ fieldId: field.id, fieldKey: field.key, itemIndex, value, fileUrl: null, fileName: null })
      continue
    }
    if (knownFiles.has(value)) {
      rows.push({ fieldId: field.id, fieldKey: field.key, itemIndex, value: null, fileUrl: value, fileName: knownFiles.get(value) ?? null })
      continue
    }
    if (!getOwnedBlobPathname(value, userId)) throw new ActionError("Pièce jointe non autorisée")
    const check = await verifyUploadedBlob(value)
    if (!check.ok) throw new ActionError(`${field.label} : ${check.error}`)
    rows.push({
      fieldId: field.id,
      fieldKey: field.key,
      itemIndex,
      value: null,
      fileUrl: value,
      fileName: fileNames.get(value) || "document",
    })
  }
  return rows
}

/** Étape transmise par le client, conservée seulement si elle appartient à la démarche. */
function resolveStepId(def: FormDefinition, stepId: number | null | undefined): number | null {
  return stepId && def.steps.some((s) => s.id === stepId) ? stepId : null
}

/** Réponses enregistrées d'une demande, au format des réponses du questionnaire. */
function storedAnswersInput(rows: { fieldId: number; itemIndex: number | null; value: string | null; fileUrl: string | null }[]): AnswersInput {
  return {
    values: rows.map((r) => ({ fieldId: r.fieldId, itemIndex: r.itemIndex, value: r.value, fileUrl: r.fileUrl })),
    groupCounts: [],
  }
}

type SubmitOutcome = { paymentUrl?: string; paymentError?: string }
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/**
 * Soumission d'une demande (dans une transaction ouverte). Une démarche payante
 * jamais payée reste en brouillon : elle sera soumise au paiement.
 */
async function submitInTx(
  tx: Tx,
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

async function loadActiveDocumentType(publicId: string) {
  const [docType] = await db
    .select()
    .from(documentType)
    .where(and(eq(documentType.publicId, publicId), eq(documentType.active, true)))
    .limit(1)
  if (!docType) throw new ActionError("Démarche introuvable")
  return docType
}

async function resolveOwnedCompany(userId: string, companyPublicId: string | null | undefined): Promise<number | null> {
  if (!companyPublicId) return null
  const [owned] = await db
    .select({ id: company.id })
    .from(company)
    .where(and(eq(company.publicId, companyPublicId), eq(company.userId, userId)))
    .limit(1)
  if (!owned) throw new ActionError("Entreprise introuvable")
  return owned.id
}

async function writeValues(tx: Tx, requestId: number, rows: ValueRow[]) {
  await tx.delete(requestValue).where(eq(requestValue.requestId, requestId))
  if (rows.length > 0) {
    await tx.insert(requestValue).values(rows.map((r) => ({ ...r, requestId })))
  }
}

/** Création d'une demande (brouillon, ou soumise / en attente de paiement). */
async function createRequestCore(
  user: { id: string; name: string; email: string },
  input: z.infer<typeof createRequestSchema>
) {
  const docType = await loadActiveDocumentType(input.documentTypeId)
  const companyId = await resolveOwnedCompany(user.id, input.companyId)
  const def = await loadFormDefinition(docType.id)
  const rows = await buildValueRows(user.id, def, input, input.submit)
  const paid = input.submit && docType.price > 0

  const reference = generateReference()
  const created = await db.transaction(async (tx) => {
    // Une collision de référence est rattrapée par runAction (contrainte d'unicité).
    const [created] = await tx
      .insert(request)
      .values({
        reference,
        userId: user.id,
        documentTypeId: docType.id,
        companyId,
        lastStepId: resolveStepId(def, input.stepId),
        status: input.submit && !paid ? "submitted" : "draft",
      })
      .returning({ id: request.id, publicId: request.publicId })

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
    return created
  })

  const outcome = paid ? await startPaymentOutcome(created.id, user) : {}
  revalidatePath("/dashboard")
  return { id: created.publicId, reference, ...outcome }
}

/**
 * Mise à jour des réponses d'un brouillon ou d'une demande en « Infos requises ».
 * `autosave` : sauvegarde automatique de l'assistant (brouillon seulement, sans
 * événement d'historique, sans soumission).
 */
async function updateRequestCore(
  user: { id: string; name: string; email: string },
  input: z.infer<typeof updateRequestSchema>,
  { autosave = false }: { autosave?: boolean } = {}
) {
  const editable = autosave ? ["draft"] : ["draft", "need_info"]
  const [row] = await db
    .select({ req: request, price: documentType.price })
    .from(request)
    .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
    .where(and(eq(request.publicId, input.id), eq(request.userId, user.id)))
    .limit(1)
  if (!row) throw new ActionError("Demande introuvable")
  if (!editable.includes(row.req.status)) throw new ActionError("Cette demande ne peut plus être modifiée")
  const requestId = row.req.id

  const def = await loadFormDefinition(row.req.documentTypeId)
  const existing = await db.select().from(requestValue).where(eq(requestValue.requestId, requestId))
  const knownFiles = new Map(existing.flatMap((v) => (v.fileUrl ? [[v.fileUrl, v.fileName] as const] : [])))
  const rows = await buildValueRows(user.id, def, input, input.submit, knownFiles)

  const { needsPayment } = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(request).where(eq(request.id, requestId)).for("update")
    if (!current || !editable.includes(current.status)) {
      throw new ActionError("Cette demande ne peut plus être modifiée")
    }
    await writeValues(tx, requestId, rows)
    await tx
      .update(request)
      .set({ lastStepId: resolveStepId(def, input.stepId), updatedAt: new Date() })
      .where(eq(request.id, requestId))
    if (!autosave) {
      await tx.insert(requestEvent).values({
        requestId,
        actorId: user.id,
        actorName: user.name,
        type: "updated",
        message: "Informations de la demande modifiées",
      })
    }
    return input.submit ? submitInTx(tx, current, row.price, user) : { needsPayment: false }
  })

  // Pièces remplacées : suppression best effort, après le commit.
  const keptUrls = new Set(rows.flatMap((r) => (r.fileUrl ? [r.fileUrl] : [])))
  const replaced = existing.flatMap((v) => (v.fileUrl && !keptUrls.has(v.fileUrl) ? [v.fileUrl] : []))
  if (replaced.length > 0) {
    await del(replaced).catch((error) => logger.warn("Suppression des anciennes pièces impossible", { requestId, error }))
  }

  const outcome = needsPayment ? await startPaymentOutcome(requestId, user) : {}
  // Pas de revalidation pour la sauvegarde automatique : elle rafraîchirait la page en
  // cours de saisie (et la redirigerait vers la page de modification du brouillon).
  if (!autosave) {
    revalidatePath(`/dashboard/demandes/${input.id}`)
    revalidatePath("/dashboard")
  }
  return { id: input.id, ...outcome }
}

// Create a request for a document type and store submitted field values.
export async function createRequest(
  rawInput: unknown
): Promise<ActionResult<{ id: string; reference: string } & SubmitOutcome>> {
  return runAction(async () => {
    const user = await requireUser()
    const input = createRequestSchema.parse(rawInput)
    return createRequestCore(user, input)
  })
}

/** Modification d'un brouillon ou d'une demande en « Infos requises ». */
export async function updateRequest(rawInput: unknown): Promise<ActionResult<{ id: string } & SubmitOutcome>> {
  return runAction(async () => {
    const user = await requireUser()
    const input = updateRequestSchema.parse(rawInput)
    return updateRequestCore(user, input)
  })
}

/**
 * Sauvegarde automatique de l'assistant à chaque changement d'étape : crée le brouillon
 * au premier passage, puis met à jour ses réponses et l'étape atteinte. Formats contrôlés,
 * champs obligatoires non exigés. Réservée aux brouillons.
 */
export async function saveDraftStepAction(rawInput: unknown): Promise<ActionResult<{ id: string }>> {
  return runAction(async () => {
    const user = await requireUser()
    const input = saveDraftStepSchema.parse(rawInput)
    if (input.id) {
      const { id } = await updateRequestCore(user, { ...input, id: input.id, submit: false }, { autosave: true })
      return { id }
    }
    const { id } = await createRequestCore(user, { ...input, submit: false })
    return { id }
  })
}

// Client submits a previously saved draft (or answers a "need_info" request).
export async function submitRequest(id: string): Promise<ActionResult<SubmitOutcome>> {
  return runAction(async () => {
    const user = await requireUser()
    const publicId = publicIdSchema.parse(id)

    const { needsPayment, requestId } = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ req: request, price: documentType.price })
        .from(request)
        .innerJoin(documentType, eq(documentType.id, request.documentTypeId))
        .where(and(eq(request.publicId, publicId), eq(request.userId, user.id)))
        .limit(1)
      if (!row) throw new ActionError("Demande introuvable")
      const requestId = row.req.id
      if (row.req.status !== "draft" && row.req.status !== "need_info") {
        throw new ActionError("Cette demande ne peut plus être soumise")
      }

      // Revalider tout le questionnaire (conditions, blocs, obligatoires) au moment de la soumission.
      const def = await loadFormDefinition(row.req.documentTypeId, { executor: tx })
      const values = await tx
        .select({ fieldId: requestValue.fieldId, itemIndex: requestValue.itemIndex, value: requestValue.value, fileUrl: requestValue.fileUrl })
        .from(requestValue)
        .where(eq(requestValue.requestId, requestId))
      // Valeurs de champs archivés ou déplacés (dans / hors d'un bloc) depuis : conservées
      // en base, ignorées ici.
      const groupIds = new Set(def.groups.map((g) => g.id))
      const inGroup = new Map(def.fields.map((f) => [f.id, f.groupId !== null && groupIds.has(f.groupId)]))
      const usable = values.filter((v) => inGroup.has(v.fieldId) && inGroup.get(v.fieldId) === (v.itemIndex !== null))
      const { answers } = toAnswers(def, storedAnswersInput(usable))
      const firstError = Object.values(validateAnswers(def, answers, { mode: "submit" }).errors)[0]
      if (firstError) throw new ActionError(firstError)

      return { ...(await submitInTx(tx, row.req, row.price, user)), requestId }
    })

    const outcome = needsPayment ? await startPaymentOutcome(requestId, user) : {}

    revalidatePath(`/dashboard/demandes/${publicId}`)
    revalidatePath("/dashboard")
    return outcome
  })
}
