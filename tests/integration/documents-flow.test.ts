import { and, eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { documentFieldGroup, documentStep, emailPreference, request, requestEvent, requestValue } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { createRequest, saveRequestDocuments, submitRequest, updateRequest } from "@/app/actions/requests"
import { adminUpdateRequestStatus } from "@/app/actions/admin"
import { processPaymentSuccess, startRequestPayment } from "@/lib/fedapay"
import { sendDraftReminders } from "@/lib/draft-reminders"
import { POST as unsubscribePost, GET as unsubscribeGet } from "@/app/api/unsubscribe/route"
import { canStaffTransition } from "@/lib/status"
import { addField, createDocumentType, createRequest as insertRequest, createUser, resetDatabase, type TestUser } from "./helpers"

const session = vi.hoisted(() => ({ current: null as null | TestUser }))
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => session.current,
  requireUser: async () => {
    const { ActionError } = await import("@/lib/action-error")
    if (!session.current) throw new ActionError("Vous devez être connecté")
    return session.current
  },
}))

// E-mails capturés (destinataire, sujet, en-têtes).
const mail = vi.hoisted(() => ({ sent: [] as { to: string; subject: string; html: string; headers?: Record<string, string> }[] }))
vi.mock("@/lib/email", () => ({
  sendEmail: vi.fn(async (input: { to: string; subject: string; html: string; headers?: Record<string, string> }) => {
    mail.sent.push(input)
    return { success: true }
  }),
}))

// Vercel Blob simulé : toute pièce est un PDF valide.
const PDF_HEADER = new TextEncoder().encode("%PDF-1.7\n%âãÏÓ\n")
vi.mock("@vercel/blob", () => ({
  get: vi.fn(async () => ({
    statusCode: 200,
    blob: { contentType: "application/pdf", size: 1234 },
    stream: new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(PDF_HEADER)
        controller.close()
      },
    }),
  })),
  del: vi.fn(async () => {}),
}))

const blobUrl = (userId: string, name: string) => `https://store.private.blob.vercel-storage.com/requests/${userId}/${name}.pdf`
const DAY = 24 * 60 * 60 * 1000

beforeEach(async () => {
  await resetDatabase()
  session.current = null
  mail.sent = []
})

/**
 * Création de société : forme (SA → statuts signés exigés), associés (2 à 3) avec pièce
 * d'identité obligatoire après paiement, RIB facultatif après paiement.
 */
async function companyType(price = 0) {
  const type = await createDocumentType(price)
  const [s1, s2] = await db
    .insert(documentStep)
    .values([
      { documentTypeId: type.id, title: "Société", sortOrder: 10 },
      { documentTypeId: type.id, title: "Associés", sortOrder: 20 },
    ])
    .returning()
  const [group] = await db
    .insert(documentFieldGroup)
    .values({ documentTypeId: type.id, stepId: s2.id, key: "associes", label: "Associés", itemLabel: "Associé", minItems: 2, maxItems: 3 })
    .returning()
  const forme = await addField(type.id, { stepId: s1.id, fieldKey: "forme", label: "Forme", fieldType: "select", options: ["SARL", "SA"], sortOrder: 1 })
  const statuts = await addField(type.id, {
    stepId: s1.id,
    fieldKey: "statuts",
    label: "Statuts signés",
    fieldType: "file",
    phase: "documents",
    sortOrder: 2,
    visibleIf: { fieldKey: "forme", operator: "equals", value: "SA" },
  })
  const rib = await addField(type.id, { stepId: s1.id, fieldKey: "rib", label: "RIB", phase: "documents", required: false, sortOrder: 3 })
  const nom = await addField(type.id, { stepId: s2.id, groupId: group.id, fieldKey: "nom", label: "Nom", sortOrder: 1 })
  const cni = await addField(type.id, { stepId: s2.id, groupId: group.id, fieldKey: "cni", label: "Pièce d'identité", fieldType: "file", phase: "documents", sortOrder: 2 })
  return { type, group, fields: { forme, statuts, rib, nom, cni } }
}

type Fields = Awaited<ReturnType<typeof companyType>>["fields"]

const questionnaire = (f: Fields, forme = "SARL") => [
  { fieldId: f.forme.id, value: forme },
  { fieldId: f.nom.id, itemIndex: 0, value: "Awa" },
  { fieldId: f.nom.id, itemIndex: 1, value: "Koffi" },
]

async function createAwaiting(client: TestUser, forme = "SARL") {
  const { type, group, fields } = await companyType(0)
  const created = await createRequest({
    documentTypeId: type.publicId,
    values: questionnaire(fields, forme),
    groupCounts: [{ groupId: group.id, count: 2 }],
    submit: true,
  })
  if (!created.ok) throw new Error(created.error)
  return { type, group, fields, id: created.data.id, status: created.data.status }
}

async function requestRow(publicId: string) {
  const [row] = await db.select().from(request).where(eq(request.publicId, publicId))
  return row
}

describe("pièces après paiement (D1) : statut « Pièces attendues »", () => {
  it("démarche gratuite : pièces obligatoires manquantes → awaiting_documents", async () => {
    const client = await createUser("client")
    session.current = client
    const { id, status } = await createAwaiting(client)
    expect(status).toBe("awaiting_documents")
    expect((await requestRow(id)).status).toBe("awaiting_documents")
    const events = await db.select().from(requestEvent)
    expect(events.map((e) => e.type)).toEqual(["awaiting_documents"])
  })

  it("démarche sans pièce obligatoire : soumise directement", async () => {
    session.current = await createUser("client")
    const type = await createDocumentType(0)
    const nom = await addField(type.id, { fieldKey: "nom" })
    await addField(type.id, { fieldKey: "rib", phase: "documents", required: false })
    const created = await createRequest({ documentTypeId: type.publicId, values: [{ fieldId: nom.id, value: "Awa" }], submit: true })
    expect(created.ok && created.data.status).toBe("submitted")
  })

  it("démarche payante : brouillon jusqu'au paiement, puis pièces attendues ; e-mail vers le dépôt des pièces", async () => {
    const client = await createUser("client")
    session.current = client
    const { type, group, fields } = await companyType(5000)
    const created = await createRequest({
      documentTypeId: type.publicId,
      values: questionnaire(fields),
      groupCounts: [{ groupId: group.id, count: 2 }],
      submit: true,
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    const req = await requestRow(created.data.id)
    expect(req.status).toBe("draft")

    const started = await startRequestPayment({ requestId: req.id, user: client })
    if (!started.success) throw new Error(started.error)
    await processPaymentSuccess({ reference: started.reference, transactionId: "T1" })
    expect(await requestRow(created.data.id)).toMatchObject({ status: "awaiting_documents", paymentStatus: "paid" })
    const confirmation = mail.sent.find((m) => m.subject.startsWith("Confirmation de votre paiement"))
    expect(confirmation?.html).toContain(`/dashboard/demandes/${created.data.id}/pieces`)

    // Webhook rejoué : idempotent, le statut ne bouge pas.
    await processPaymentSuccess({ reference: started.reference, transactionId: "T1" })
    expect((await requestRow(created.data.id)).status).toBe("awaiting_documents")
  })

  it("payée sans pièce obligatoire manquante : soumise au paiement", async () => {
    const client = await createUser("client")
    session.current = client
    const type = await createDocumentType(5000)
    const nom = await addField(type.id, { fieldKey: "nom" })
    const created = await createRequest({ documentTypeId: type.publicId, values: [{ fieldId: nom.id, value: "Awa" }], submit: true })
    if (!created.ok) throw new Error(created.error)
    const req = await requestRow(created.data.id)
    const started = await startRequestPayment({ requestId: req.id, user: client })
    if (!started.success) throw new Error(started.error)
    await processPaymentSuccess({ reference: started.reference })
    expect((await requestRow(created.data.id)).status).toBe("submitted")
  })

  it("dépôt des pièces : enregistrement partiel, pièces exigées à l'envoi, puis soumission", async () => {
    const client = await createUser("client")
    session.current = client
    const { fields, id } = await createAwaiting(client, "SA")

    // Enregistrer sans transmettre : rien d'obligatoire, statut inchangé.
    const partial = await saveRequestDocuments({
      id,
      values: [{ fieldId: fields.cni.id, itemIndex: 0, fileUrl: blobUrl(client.id, "cni-awa"), fileName: "cni-awa.pdf" }],
      submit: false,
    })
    expect(partial).toEqual({ ok: true, data: { id, status: "awaiting_documents" } })

    // Transmettre sans la pièce du 2e associé ni les statuts (SA) : refusé.
    const missing = await saveRequestDocuments({
      id,
      values: [{ fieldId: fields.cni.id, itemIndex: 0, fileUrl: blobUrl(client.id, "cni-awa") }],
      submit: true,
    })
    expect(!missing.ok && missing.error).toMatch(/obligatoire/)

    const done = await saveRequestDocuments({
      id,
      values: [
        { fieldId: fields.cni.id, itemIndex: 0, fileUrl: blobUrl(client.id, "cni-awa") },
        { fieldId: fields.cni.id, itemIndex: 1, fileUrl: blobUrl(client.id, "cni-koffi"), fileName: "cni-koffi.pdf" },
        { fieldId: fields.statuts.id, fileUrl: blobUrl(client.id, "statuts") },
        { fieldId: fields.rib.id, value: "BJ066 01001" },
      ],
      submit: true,
    })
    expect(done).toEqual({ ok: true, data: { id, status: "submitted" } })

    const req = await requestRow(id)
    const values = await db.select().from(requestValue).where(eq(requestValue.requestId, req.id))
    // Questionnaire intact (forme + 2 noms) et pièces ajoutées (2 CNI, statuts, RIB).
    expect(values.map((v) => v.fieldKey).sort()).toEqual(["cni", "cni", "forme", "nom", "nom", "rib", "statuts"])
    expect(values.find((v) => v.fieldKey === "cni" && v.itemIndex === 0)?.fileName).toBe("cni-awa.pdf")
    const events = await db.select().from(requestEvent).where(eq(requestEvent.requestId, req.id))
    expect(events.map((e) => e.type)).toContain("submitted")

    // Plus modifiable une fois transmise.
    const again = await saveRequestDocuments({ id, values: [], submit: true })
    expect(again).toEqual({ ok: false, error: "Les pièces de cette demande ne sont plus modifiables" })
  })

  it("dépôt des pièces : refuse champ du questionnaire, élément hors bloc, pièce d'autrui, demande d'autrui", async () => {
    const client = await createUser("client")
    session.current = client
    const { fields, id } = await createAwaiting(client)

    const questionnaireField = await saveRequestDocuments({ id, values: [{ fieldId: fields.forme.id, value: "SA" }], submit: false })
    expect(questionnaireField).toEqual({ ok: false, error: "Champ inconnu pour cette étape" })

    const outOfGroup = await saveRequestDocuments({
      id,
      values: [{ fieldId: fields.cni.id, itemIndex: 2, fileUrl: blobUrl(client.id, "x") }],
      submit: false,
    })
    expect(outOfGroup).toEqual({ ok: false, error: "Élément de bloc hors limites" })

    const foreignFile = await saveRequestDocuments({
      id,
      values: [{ fieldId: fields.cni.id, itemIndex: 0, fileUrl: blobUrl("quelqu-un-d-autre", "x") }],
      submit: false,
    })
    expect(foreignFile).toEqual({ ok: false, error: "Pièce jointe non autorisée" })

    session.current = await createUser("client", "Intrus")
    expect(await saveRequestDocuments({ id, values: [], submit: false })).toEqual({ ok: false, error: "Demande introuvable" })
  })

  it("un brouillon ne passe pas par le dépôt des pièces ; ses pièces déjà jointes sont conservées à la modification", async () => {
    const client = await createUser("client")
    session.current = client
    const { type, group, fields } = await companyType(5000)
    const draft = await insertRequest(client.id, type.id)
    // Pièce jointe héritée (brouillon antérieur au lot C).
    await db.insert(requestValue).values({ requestId: draft.id, fieldId: fields.cni.id, fieldKey: "cni", itemIndex: 0, fileUrl: blobUrl(client.id, "old"), fileName: "old.pdf" })

    expect(await saveRequestDocuments({ id: draft.publicId, values: [], submit: false })).toEqual({
      ok: false,
      error: "Les pièces de cette demande ne sont plus modifiables",
    })

    const updated = await updateRequest({
      id: draft.publicId,
      values: questionnaire(fields),
      groupCounts: [{ groupId: group.id, count: 2 }],
      submit: false,
    })
    expect(updated.ok).toBe(true)
    const values = await db.select().from(requestValue).where(eq(requestValue.requestId, draft.id))
    expect(values.map((v) => v.fieldKey).sort()).toEqual(["cni", "forme", "nom", "nom"])
  })

  it("soumission d'un brouillon gratuit depuis le détail : pièces attendues", async () => {
    const client = await createUser("client")
    session.current = client
    const { type, group, fields } = await companyType(0)
    const saved = await createRequest({
      documentTypeId: type.publicId,
      values: questionnaire(fields),
      groupCounts: [{ groupId: group.id, count: 2 }],
      submit: false,
    })
    if (!saved.ok) throw new Error(saved.error)
    expect(await submitRequest(saved.data.id)).toEqual({ ok: true, data: {} })
    expect((await requestRow(saved.data.id)).status).toBe("awaiting_documents")
  })

  it("transitions du personnel depuis « Pièces attendues »", async () => {
    expect(canStaffTransition("awaiting_documents", "in_review")).toBe(true)
    expect(canStaffTransition("awaiting_documents", "need_info")).toBe(true)
    expect(canStaffTransition("awaiting_documents", "rejected")).toBe(true)
    expect(canStaffTransition("awaiting_documents", "completed")).toBe(false)
    expect(canStaffTransition("awaiting_documents", "submitted")).toBe(false)
    expect(canStaffTransition("draft", "awaiting_documents")).toBe(false)

    const client = await createUser("client")
    session.current = client
    const { id } = await createAwaiting(client)
    session.current = await createUser("agent")
    const res = await adminUpdateRequestStatus(id, "in_review", "Pièces reçues par WhatsApp")
    expect(res).toMatchObject({ ok: true })
    expect((await requestRow(id)).status).toBe("in_review")
  })
})

describe("relance des brouillons non payés", () => {
  async function draftUpdatedAgo(days: number, userRole: "client" | "agent" = "client") {
    const client = await createUser(userRole)
    const type = await createDocumentType(5000)
    const req = await insertRequest(client.id, type.id)
    await db.update(request).set({ updatedAt: new Date(Date.now() - days * DAY) }).where(eq(request.id, req.id))
    return { client, req }
  }

  it("J+1 puis J+3, une fois chacune, même si la tâche tourne deux fois", async () => {
    const { client, req } = await draftUpdatedAgo(1.5)
    const now = new Date()

    expect(await sendDraftReminders(now)).toBe(1)
    expect(await sendDraftReminders(now)).toBe(0)
    expect(mail.sent).toHaveLength(1)
    expect(mail.sent[0].to).toBe(client.email)
    expect(mail.sent[0].html).toContain(`/dashboard/demandes/${req.publicId}`)
    expect(mail.sent[0].headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click")
    expect(mail.sent[0].headers?.["List-Unsubscribe"]).toMatch(/\/api\/unsubscribe\?token=[0-9a-f-]{36}>$/)

    // Le lendemain : trop tôt pour la seconde relance.
    expect(await sendDraftReminders(new Date(now.getTime() + 1 * DAY))).toBe(0)
    // Deux jours après la première : seconde relance, puis plus rien.
    expect(await sendDraftReminders(new Date(now.getTime() + 2 * DAY + 1000))).toBe(1)
    expect(await sendDraftReminders(new Date(now.getTime() + 10 * DAY))).toBe(0)
    const [row] = await db.select().from(request).where(eq(request.id, req.id))
    expect(row.draftReminderCount).toBe(2)
    // La relance ne touche pas à la date de dernière activité.
    expect(row.updatedAt.getTime()).toBeLessThan(now.getTime() - DAY)
  })

  it("ignore brouillons récents ou anciens, demandes soumises, personnel et comptes non vérifiés", async () => {
    await draftUpdatedAgo(0.5) // trop récent
    await draftUpdatedAgo(20) // trop ancien
    await draftUpdatedAgo(2, "agent") // personnel
    const { req: submitted } = await draftUpdatedAgo(2)
    await db.update(request).set({ status: "submitted" }).where(eq(request.id, submitted.id))
    const { client: unverified } = await draftUpdatedAgo(2)
    const { user } = await import("@/lib/db/schema")
    await db.update(user).set({ emailVerified: false }).where(eq(user.id, unverified.id))

    expect(await sendDraftReminders()).toBe(0)
    expect(mail.sent).toHaveLength(0)
  })

  it("désinscription en un clic : plus aucune relance ; GET ne désinscrit pas", async () => {
    const { client } = await draftUpdatedAgo(1.5)
    const now = new Date()
    expect(await sendDraftReminders(now)).toBe(1)
    const [pref] = await db.select().from(emailPreference).where(eq(emailPreference.userId, client.id))

    const preview = await unsubscribeGet(new Request(`http://localhost/api/unsubscribe?token=${pref.unsubscribeToken}`))
    expect(preview.status).toBe(303)
    expect(preview.headers.get("location")).toContain(`/desinscription?token=${pref.unsubscribeToken}`)
    const [still] = await db.select().from(emailPreference).where(eq(emailPreference.userId, client.id))
    expect(still.draftRemindersOptOutAt).toBeNull()

    const res = await unsubscribePost(
      new Request(`http://localhost/api/unsubscribe?token=${pref.unsubscribeToken}`, { method: "POST", body: "List-Unsubscribe=One-Click" })
    )
    expect(res.status).toBe(303)
    expect(res.headers.get("location")).toContain("/desinscription?fait=1")
    const [after] = await db
      .select()
      .from(emailPreference)
      .where(and(eq(emailPreference.userId, client.id)))
    expect(after.draftRemindersOptOutAt).not.toBeNull()

    expect(await sendDraftReminders(new Date(now.getTime() + 3 * DAY))).toBe(0)

    const unknown = await unsubscribePost(new Request("http://localhost/api/unsubscribe?token=00000000-0000-4000-8000-000000000000", { method: "POST" }))
    expect(unknown.headers.get("location")).toContain("erreur=1")
  })
})
