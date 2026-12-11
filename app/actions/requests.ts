"use server"

import { db } from "@/lib/db"
import { company, request, requestValue, requestEvent, documentType } from "@/lib/db/schema"
import { requireUser } from "@/lib/session"
import { and, eq, inArray, notInArray, type SQL } from "drizzle-orm"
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
import { effectivePhase, type Answers, type FormDefinition } from "@/lib/form-logic"
import { answersFromStoredValues, answersToActionInput } from "@/lib/request-answers"
import { statusAfterQuestionnaire } from "@/lib/request-documents"
import { createAuditLog } from "@/lib/audit"
import type { FieldPhase } from "@/lib/status"
import { applyRequestPricing } from "@/lib/offers"
import { MAX_OPTIONS, type PricingSelection } from "@/lib/pricing"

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

/**
 * Formule et options choisies (lot D) : des clés seulement, jamais de montant. Absentes :
 * la sélection déjà enregistrée (ou la formule par défaut) est conservée.
 */
const pricingInputSchema = {
  offer: z.string().trim().min(1).max(60).nullish(),
  options: z.array(z.string().trim().min(1).max(60)).max(MAX_OPTIONS).nullish(),
}

const createRequestSchema = z.object({
  documentTypeId: publicIdSchema,
  companyId: publicIdSchema.nullish(),
  ...answersInputSchema,
  ...pricingInputSchema,
  submit: z.boolean(),
})

const updateRequestSchema = z.object({
  id: publicIdSchema,
  ...answersInputSchema,
  ...pricingInputSchema,
  submit: z.boolean(),
})

const saveDocumentsSchema = z.object({
  id: publicIdSchema,
  values: z.array(submittedValueSchema).max(1000),
  /** Faux : enregistrer sans transmettre ; vrai : pièces obligatoires exigées, puis soumission. */
  submit: z.boolean(),
})

const saveDraftStepSchema = z.object({
  /** Absent tant que le brouillon n'existe pas : il est alors créé. */
  id: publicIdSchema.nullish(),
  documentTypeId: publicIdSchema,
  companyId: publicIdSchema.nullish(),
  ...answersInputSchema,
  ...pricingInputSchema,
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
 * `phase` : seuls les champs de cette phase sont validés et renvoyés (voir `validateAnswers`).
 */
async function buildValueRows(
  userId: string,
  def: FormDefinition,
  input: AnswersInput,
  submit: boolean,
  knownFiles: Map<string, string | null> = new Map(),
  phase?: FieldPhase
): Promise<ValueRow[]> {
  const { answers, fileNames } = toAnswers(def, input)
  const result = validateAnswers(def, answers, { mode: submit ? "submit" : "draft", phase })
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

function selectionFromInput(input: { offer?: string | null; options?: string[] | null }): PricingSelection | null {
  return input.offer ? { offerKey: input.offer, optionKeys: input.options ?? [] } : null
}

/** Le montant ne se recalcule que sur un brouillon jamais payé ; ensuite il reste figé. */
function pricingEditable(req: Pick<typeof request.$inferSelect, "status" | "paymentStatus">) {
  return req.status === "draft" && req.paymentStatus !== "paid"
}
type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Phase du questionnaire modifiable selon le statut : le questionnaire seul pour un brouillon, tout en « Infos requises ». */
function editablePhase(status: string): FieldPhase | undefined {
  return status === "draft" ? "questionnaire" : undefined
}

/** Champs actifs de la phase « pièces » (leurs réponses sont gérées par `saveRequestDocuments`). */
function documentFieldIds(def: FormDefinition): number[] {
  return def.fields.filter((f) => effectivePhase(f) === "documents").map((f) => f.id)
}

/**
 * Soumission d'une demande (dans une transaction ouverte, réponses et montant déjà écrits).
 * Une demande dont le total figé est payant et jamais payée reste en brouillon : elle sera
 * soumise au paiement. Un brouillon dont des pièces obligatoires manquent passe en
 * « Pièces attendues » (D1).
 */
async function submitInTx(
  tx: Tx,
  req: typeof request.$inferSelect,
  total: number,
  actor: { id: string; name: string }
): Promise<{ needsPayment: boolean; status?: string }> {
  if (req.status === "draft" && total > 0 && req.paymentStatus !== "paid") {
    return { needsPayment: true }
  }
  const nextStatus = req.status === "draft" ? await statusAfterQuestionnaire(tx, req.id, req.documentTypeId) : "submitted"
  const updated = await tx
    .update(request)
    .set({ status: nextStatus, updatedAt: new Date() })
    .where(and(eq(request.id, req.id), inArray(request.status, ["draft", "need_info"])))
    .returning({ id: request.id })
  if (updated.length === 0) throw new ActionError("Cette demande ne peut plus être soumise")
  await tx.insert(requestEvent).values({
    requestId: req.id,
    actorId: actor.id,
    actorName: actor.name,
    type: nextStatus,
    message:
      req.status === "need_info"
        ? "Demande complétée et soumise à nouveau"
        : nextStatus === "awaiting_documents"
          ? "Questionnaire validé, pièces justificatives attendues"
          : "Demande soumise",
  })
  return { needsPayment: false, status: nextStatus }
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

/** Remplace les réponses d'une demande ; `scope` limite les lignes remplacées (les autres sont conservées). */
async function writeValues(tx: Tx, requestId: number, rows: ValueRow[], scope?: SQL) {
  await tx.delete(requestValue).where(and(eq(requestValue.requestId, requestId), scope))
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
  // Création : le questionnaire seul ; les pièces sont demandées après le paiement (D1).
  const rows = await buildValueRows(user.id, def, input, input.submit, new Map(), "questionnaire")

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
        status: "draft",
      })
      .returning({ id: request.id, publicId: request.publicId })

    if (rows.length > 0) {
      await tx.insert(requestValue).values(rows.map((r) => ({ ...r, requestId: created.id })))
    }

    // Montant figé d'après la formule et les options choisies (recalculé côté serveur).
    const pricing = await applyRequestPricing(
      tx,
      { id: created.id, documentTypeId: docType.id, pricing: null, userId: user.id },
      selectionFromInput(input)
    )
    const paid = input.submit && pricing.totalAmount > 0

    // Démarche gratuite soumise : en attente des pièces s'il en manque, sinon soumise.
    const status = input.submit && !paid ? await statusAfterQuestionnaire(tx, created.id, docType.id) : "draft"
    if (status !== "draft") {
      await tx.update(request).set({ status, updatedAt: new Date() }).where(eq(request.id, created.id))
    }

    await tx.insert(requestEvent).values({
      requestId: created.id,
      actorId: user.id,
      actorName: user.name,
      type: status === "draft" ? "created" : status,
      message: !input.submit
        ? "Brouillon créé"
        : paid
          ? "Demande créée, en attente de paiement"
          : status === "awaiting_documents"
            ? "Questionnaire validé, pièces justificatives attendues"
            : "Demande soumise",
    })
    return { ...created, status, paid }
  })

  const outcome = created.paid ? await startPaymentOutcome(created.id, user) : {}
  revalidatePath("/dashboard")
  return { id: created.publicId, reference, status: created.status, ...outcome }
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
  const [req] = await db
    .select()
    .from(request)
    .where(and(eq(request.publicId, input.id), eq(request.userId, user.id)))
    .limit(1)
  if (!req) throw new ActionError("Demande introuvable")
  if (!editable.includes(req.status)) throw new ActionError("Cette demande ne peut plus être modifiée")
  const requestId = req.id

  const def = await loadFormDefinition(req.documentTypeId)
  const phase = editablePhase(req.status)
  // Brouillon : seules les réponses du questionnaire sont remplacées (pièces conservées).
  const docIds = phase === "questionnaire" ? documentFieldIds(def) : []
  const existing = await db.select().from(requestValue).where(eq(requestValue.requestId, requestId))
  const replaceable = existing.filter((v) => !docIds.includes(v.fieldId))
  const knownFiles = new Map(replaceable.flatMap((v) => (v.fileUrl ? [[v.fileUrl, v.fileName] as const] : [])))
  const rows = await buildValueRows(user.id, def, input, input.submit, knownFiles, phase)

  const { needsPayment, status } = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(request).where(eq(request.id, requestId)).for("update")
    // Le statut ne doit pas avoir changé de phase entre la lecture et l'écriture.
    if (!current || !editable.includes(current.status) || editablePhase(current.status) !== phase) {
      throw new ActionError("Cette demande ne peut plus être modifiée")
    }
    await writeValues(tx, requestId, rows, docIds.length > 0 ? notInArray(requestValue.fieldId, docIds) : undefined)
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
    // Brouillon non payé : montant recalculé (nouvelle sélection, ou prix du catalogue mis à
    // jour) ; ensuite il reste celui payé.
    const total = pricingEditable(current)
      ? (await applyRequestPricing(tx, current, selectionFromInput(input))).totalAmount
      : current.totalAmount
    return input.submit ? submitInTx(tx, current, total, user) : { needsPayment: false, status: current.status }
  })

  await deleteReplacedFiles(requestId, replaceable, rows)

  const outcome = needsPayment ? await startPaymentOutcome(requestId, user) : {}
  // Pas de revalidation pour la sauvegarde automatique : elle rafraîchirait la page en
  // cours de saisie (et la redirigerait vers la page de modification du brouillon).
  if (!autosave) {
    revalidatePath(`/dashboard/demandes/${input.id}`)
    revalidatePath("/dashboard")
  }
  return { id: input.id, status, ...outcome }
}

/** Pièces remplacées : suppression best effort des blobs, après le commit. */
async function deleteReplacedFiles(requestId: number, previous: { fileUrl: string | null }[], rows: ValueRow[]) {
  const keptUrls = new Set(rows.flatMap((r) => (r.fileUrl ? [r.fileUrl] : [])))
  const replaced = previous.flatMap((v) => (v.fileUrl && !keptUrls.has(v.fileUrl) ? [v.fileUrl] : []))
  if (replaced.length > 0) {
    await del(replaced).catch((error) => logger.warn("Suppression des anciennes pièces impossible", { requestId, error }))
  }
}

// Create a request for a document type and store submitted field values.
export async function createRequest(
  rawInput: unknown
): Promise<ActionResult<{ id: string; reference: string; status: string } & SubmitOutcome>> {
  return runAction(async () => {
    const user = await requireUser()
    const input = createRequestSchema.parse(rawInput)
    return createRequestCore(user, input)
  })
}

/** Modification d'un brouillon ou d'une demande en « Infos requises ». */
export async function updateRequest(rawInput: unknown): Promise<ActionResult<{ id: string; status?: string } & SubmitOutcome>> {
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
      const [req] = await tx
        .select()
        .from(request)
        .where(and(eq(request.publicId, publicId), eq(request.userId, user.id)))
        .for("update")
      if (!req) throw new ActionError("Demande introuvable")
      const requestId = req.id
      if (req.status !== "draft" && req.status !== "need_info") {
        throw new ActionError("Cette demande ne peut plus être soumise")
      }

      // Revalider tout le questionnaire (conditions, blocs, obligatoires) au moment de la soumission.
      const def = await loadFormDefinition(req.documentTypeId, { executor: tx })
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
      const phase = editablePhase(req.status)
      const firstError = Object.values(validateAnswers(def, answers, { mode: "submit", phase }).errors)[0]
      if (firstError) throw new ActionError(firstError)

      // Total recalculé sur la sélection enregistrée (le catalogue a pu changer depuis).
      const total = pricingEditable(req) ? (await applyRequestPricing(tx, req, null)).totalAmount : req.totalAmount
      return { ...(await submitInTx(tx, req, total, user)), requestId }
    })

    const outcome = needsPayment ? await startPaymentOutcome(requestId, user) : {}

    revalidatePath(`/dashboard/demandes/${publicId}`)
    revalidatePath("/dashboard")
    return outcome
  })
}

/**
 * Dépôt des pièces justificatives après le paiement (statut « Pièces attendues », D1) :
 * seuls les champs de la phase `documents` sont acceptés, les réponses du questionnaire
 * (et le nombre d'éléments des blocs) restent celles enregistrées. `submit` exige les
 * pièces obligatoires puis transmet la demande aux agents.
 */
export async function saveRequestDocuments(rawInput: unknown): Promise<ActionResult<{ id: string; status: string }>> {
  return runAction(async () => {
    const user = await requireUser()
    const input = saveDocumentsSchema.parse(rawInput)

    const [req] = await db
      .select()
      .from(request)
      .where(and(eq(request.publicId, input.id), eq(request.userId, user.id)))
      .limit(1)
    if (!req) throw new ActionError("Demande introuvable")
    if (req.status !== "awaiting_documents") throw new ActionError("Les pièces de cette demande ne sont plus modifiables")

    const def = await loadFormDefinition(req.documentTypeId)
    const docIds = documentFieldIds(def)
    if (input.values.some((v) => !docIds.includes(v.fieldId))) throw new ActionError("Champ inconnu pour cette étape")

    const existing = await db.select().from(requestValue).where(eq(requestValue.requestId, req.id))
    const storedQuestionnaire = existing.filter((v) => !docIds.includes(v.fieldId))
    const previousDocuments = existing.filter((v) => docIds.includes(v.fieldId))
    // Réponses du questionnaire telles qu'enregistrées (elles alimentent les conditions) et
    // nombre d'éléments de chaque bloc : le client ne peut changer ni l'un ni l'autre ici.
    const { answers: stored, fileNames } = answersFromStoredValues(def, storedQuestionnaire)
    const base = answersToActionInput(def, stored, fileNames)
    const knownFiles = new Map(previousDocuments.flatMap((v) => (v.fileUrl ? [[v.fileUrl, v.fileName] as const] : [])))
    const rows = await buildValueRows(
      user.id,
      def,
      { values: [...base.values, ...input.values], groupCounts: base.groupCounts },
      input.submit,
      knownFiles,
      "documents"
    )

    const status = await db.transaction(async (tx) => {
      const [current] = await tx.select().from(request).where(eq(request.id, req.id)).for("update")
      if (!current || current.status !== "awaiting_documents") {
        throw new ActionError("Les pièces de cette demande ne sont plus modifiables")
      }
      if (docIds.length > 0) await writeValues(tx, req.id, rows, inArray(requestValue.fieldId, docIds))
      const status = input.submit ? "submitted" : current.status
      await tx.update(request).set({ status, updatedAt: new Date() }).where(eq(request.id, req.id))
      if (input.submit) {
        await tx.insert(requestEvent).values({
          requestId: req.id,
          actorId: user.id,
          actorName: user.name,
          type: "submitted",
          message: "Pièces justificatives déposées, demande soumise",
        })
        await createAuditLog(
          {
            actorId: user.id,
            actorRole: "client",
            action: "REQUEST_DOCUMENTS_SUBMITTED",
            entityType: "request",
            entityId: req.id,
            details: { reference: req.reference, files: rows.filter((r) => r.fileUrl).length },
          },
          tx
        )
      }
      return status
    })

    await deleteReplacedFiles(req.id, previousDocuments, rows)
    revalidatePath(`/dashboard/demandes/${input.id}`)
    revalidatePath("/dashboard")
    return { id: input.id, status }
  })
}
