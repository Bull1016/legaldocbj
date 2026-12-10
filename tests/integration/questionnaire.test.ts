import { and, eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { auditLog, documentField, documentFieldGroup, documentStep, request, requestEvent, requestValue } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { createRequest, saveDraftStepAction, submitRequest, updateRequest } from "@/app/actions/requests"
import { adminSaveQuestionnaire } from "@/app/actions/questionnaire"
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

beforeEach(async () => {
  await resetDatabase()
  session.current = null
})

/** Démarche de création de SARL : société (forme, capital conditionnel) + associés répétables (2 à 3). */
async function sarlType(price = 0) {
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
  const capital = await addField(type.id, {
    stepId: s1.id,
    fieldKey: "capital",
    label: "Capital",
    fieldType: "amount",
    sortOrder: 2,
    visibleIf: { fieldKey: "forme", operator: "equals", value: "SA" },
  })
  const nom = await addField(type.id, { stepId: s2.id, groupId: group.id, fieldKey: "nom", label: "Nom", sortOrder: 1 })
  const tel = await addField(type.id, { stepId: s2.id, groupId: group.id, fieldKey: "tel", label: "Téléphone", fieldType: "phone", required: false, sortOrder: 2 })
  const piece = await addField(type.id, { stepId: s2.id, groupId: group.id, fieldKey: "piece", label: "Pièce", fieldType: "file", required: false, sortOrder: 3 })
  return { type, steps: [s1, s2], group, fields: { forme, capital, nom, tel, piece } }
}

function sarlValues(f: Awaited<ReturnType<typeof sarlType>>["fields"], extra: { fieldId: number; itemIndex?: number | null; value?: string; fileUrl?: string }[] = []) {
  return [
    { fieldId: f.forme.id, value: "SARL" },
    { fieldId: f.nom.id, itemIndex: 0, value: "Awa" },
    { fieldId: f.nom.id, itemIndex: 1, value: "Koffi" },
    ...extra,
  ]
}

describe("réponses d'un questionnaire à étapes", () => {
  it("enregistre les éléments d'un bloc et n'enregistre jamais un champ masqué", async () => {
    session.current = await createUser("client")
    const { type, group, fields } = await sarlType()
    const result = await createRequest({
      documentTypeId: type.publicId,
      values: sarlValues(fields, [
        { fieldId: fields.capital.id, value: "1000000" }, // masqué : forme = SARL
        { fieldId: fields.tel.id, itemIndex: 1, value: "01 97 12 34 56" },
      ]),
      groupCounts: [{ groupId: group.id, count: 2 }],
      submit: true,
    })
    expect(result.ok).toBe(true)
    const [req] = await db.select().from(request)
    expect(req.status).toBe("submitted")
    const rows = await db.select().from(requestValue).where(eq(requestValue.requestId, req.id))
    expect(rows.map((r) => [r.fieldKey, r.itemIndex, r.value]).sort()).toEqual(
      [
        ["forme", null, "SARL"],
        ["nom", 0, "Awa"],
        ["nom", 1, "Koffi"],
        // Téléphone normalisé côté serveur.
        ["tel", 1, "+2290197123456"],
      ].sort()
    )
  })

  it("refuse un bloc sous le minimum à la soumission, l'accepte en brouillon", async () => {
    session.current = await createUser("client")
    const { type, group, fields } = await sarlType()
    const values = [
      { fieldId: fields.forme.id, value: "SARL" },
      { fieldId: fields.nom.id, itemIndex: 0, value: "Awa" },
    ]
    const submitted = await createRequest({ documentTypeId: type.publicId, values, groupCounts: [{ groupId: group.id, count: 1 }], submit: true })
    expect(submitted).toEqual({ ok: false, error: "Associés : au moins 2 associés" })
    const draft = await createRequest({ documentTypeId: type.publicId, values, groupCounts: [{ groupId: group.id, count: 1 }], submit: false })
    expect(draft.ok).toBe(true)
  })

  it("refuse un rang d'élément hors limites, absent ou superflu", async () => {
    session.current = await createUser("client")
    const { type, group, fields } = await sarlType()
    const over = await createRequest({
      documentTypeId: type.publicId,
      values: sarlValues(fields, [{ fieldId: fields.nom.id, itemIndex: 2, value: "Trop" }]),
      groupCounts: [{ groupId: group.id, count: 2 }],
      submit: false,
    })
    expect(over).toEqual({ ok: false, error: "Élément de bloc hors limites" })

    const beyondMax = await createRequest({
      documentTypeId: type.publicId,
      values: sarlValues(fields, [{ fieldId: fields.nom.id, itemIndex: 3, value: "Quatrième" }]),
      submit: false,
    })
    expect(beyondMax).toEqual({ ok: false, error: "Associés : 3 au maximum" })

    const declaredTooMany = await createRequest({ documentTypeId: type.publicId, values: [], groupCounts: [{ groupId: group.id, count: 4 }], submit: false })
    expect(declaredTooMany).toEqual({ ok: false, error: "Associés : 3 au maximum" })

    const missingIndex = await createRequest({ documentTypeId: type.publicId, values: [{ fieldId: fields.nom.id, value: "Awa" }], submit: false })
    expect(missingIndex).toEqual({ ok: false, error: "Emplacement de réponse invalide" })

    const extraIndex = await createRequest({ documentTypeId: type.publicId, values: [{ fieldId: fields.forme.id, itemIndex: 0, value: "SARL" }], submit: false })
    expect(extraIndex).toEqual({ ok: false, error: "Emplacement de réponse invalide" })

    const duplicate = await createRequest({
      documentTypeId: type.publicId,
      values: sarlValues(fields, [{ fieldId: fields.nom.id, itemIndex: 0, value: "Encore" }]),
      submit: false,
    })
    expect(duplicate).toEqual({ ok: false, error: "Champ en double" })
    expect(await db.select().from(request)).toHaveLength(0)
  })

  it("refuse un champ ou un bloc d'une autre démarche, et un champ archivé", async () => {
    session.current = await createUser("client")
    const { type, fields } = await sarlType()
    const other = await sarlType()
    const foreignField = await createRequest({
      documentTypeId: type.publicId,
      values: [{ fieldId: other.fields.forme.id, value: "SARL" }],
      submit: false,
    })
    expect(foreignField).toEqual({ ok: false, error: "Champ inconnu pour cette démarche" })
    const foreignGroup = await createRequest({ documentTypeId: type.publicId, values: [], groupCounts: [{ groupId: other.group.id, count: 1 }], submit: false })
    expect(foreignGroup).toEqual({ ok: false, error: "Bloc inconnu pour cette démarche" })

    await db.update(documentField).set({ archived: true }).where(eq(documentField.id, fields.forme.id))
    const archived = await createRequest({ documentTypeId: type.publicId, values: [{ fieldId: fields.forme.id, value: "SARL" }], submit: false })
    expect(archived).toEqual({ ok: false, error: "Champ inconnu pour cette démarche" })
  })

  it("vérifie le format des nouveaux types et la pièce jointe de chaque élément", async () => {
    const client = await createUser("client")
    session.current = client
    const { type, group, fields } = await sarlType()
    const badPhone = await createRequest({
      documentTypeId: type.publicId,
      values: sarlValues(fields, [{ fieldId: fields.tel.id, itemIndex: 0, value: "12" }]),
      submit: false,
    })
    expect(!badPhone.ok && badPhone.error).toMatch(/^Téléphone : numéro béninois/)

    const foreignFile = await createRequest({
      documentTypeId: type.publicId,
      values: sarlValues(fields, [{ fieldId: fields.piece.id, itemIndex: 1, fileUrl: blobUrl("quelqu-un-d-autre", "cni") }]),
      submit: false,
    })
    expect(foreignFile).toEqual({ ok: false, error: "Pièce jointe non autorisée" })

    const ok = await createRequest({
      documentTypeId: type.publicId,
      values: sarlValues(fields, [{ fieldId: fields.piece.id, itemIndex: 1, fileUrl: blobUrl(client.id, "cni") }]),
      groupCounts: [{ groupId: group.id, count: 2 }],
      submit: false,
    })
    expect(ok.ok).toBe(true)
    const [file] = await db.select().from(requestValue).where(eq(requestValue.fieldKey, "piece"))
    expect(file).toMatchObject({ itemIndex: 1, fileName: "document", value: null })
  })
})

describe("saveDraftStepAction (sauvegarde automatique)", () => {
  it("crée le brouillon au premier passage puis le met à jour, avec l'étape atteinte, sans événement", async () => {
    session.current = await createUser("client")
    const { type, steps, group, fields } = await sarlType(5000)
    const first = await saveDraftStepAction({
      documentTypeId: type.publicId,
      values: [{ fieldId: fields.forme.id, value: "SARL" }],
      groupCounts: [{ groupId: group.id, count: 2 }],
      stepId: steps[1].id,
    })
    expect(first.ok).toBe(true)
    if (!first.ok) return
    const [created] = await db.select().from(request)
    expect(created).toMatchObject({ publicId: first.data.id, status: "draft", lastStepId: steps[1].id })

    const second = await saveDraftStepAction({
      id: first.data.id,
      documentTypeId: type.publicId,
      values: sarlValues(fields),
      groupCounts: [{ groupId: group.id, count: 2 }],
      stepId: 999_999, // étape étrangère : ignorée
    })
    expect(second).toEqual({ ok: true, data: { id: first.data.id } })
    const [updated] = await db.select().from(request)
    expect(updated.lastStepId).toBeNull()
    expect(await db.select().from(requestValue)).toHaveLength(3)
    // Seul « Brouillon créé » : la sauvegarde automatique n'encombre pas l'historique.
    expect((await db.select().from(requestEvent)).map((e) => e.message)).toEqual(["Brouillon créé"])

    // Le brouillon se soumet ensuite (paiement simulé en développement).
    const submitted = await submitRequest(first.data.id)
    expect(submitted.ok).toBe(true)
  })

  it("contrôle les formats mais pas les champs obligatoires", async () => {
    session.current = await createUser("client")
    const { type, fields } = await sarlType()
    expect((await saveDraftStepAction({ documentTypeId: type.publicId, values: [] })).ok).toBe(true)
    const bad = await saveDraftStepAction({ documentTypeId: type.publicId, values: [{ fieldId: fields.forme.id, value: "GIE" }] })
    expect(bad).toEqual({ ok: false, error: "Forme : valeur non proposée" })
  })

  it("refuse la demande d'un autre client et une demande qui n'est plus un brouillon", async () => {
    const owner = await createUser("client")
    const { type } = await sarlType()
    const draft = await insertRequest(owner.id, type.id, "draft")
    const needInfo = await insertRequest(owner.id, type.id, "need_info")

    session.current = await createUser("client")
    expect(await saveDraftStepAction({ id: draft.publicId, documentTypeId: type.publicId, values: [] })).toEqual({
      ok: false,
      error: "Demande introuvable",
    })
    session.current = owner
    expect(await saveDraftStepAction({ id: needInfo.publicId, documentTypeId: type.publicId, values: [] })).toEqual({
      ok: false,
      error: "Cette demande ne peut plus être modifiée",
    })
    // « Infos requises » reste modifiable par la soumission complète.
    expect((await updateRequest({ id: needInfo.publicId, values: [], submit: false })).ok).toBe(true)
  })

  it("exige une session", async () => {
    const { type } = await sarlType()
    expect(await saveDraftStepAction({ documentTypeId: type.publicId, values: [] })).toEqual({ ok: false, error: "Vous devez être connecté" })
  })
})

describe("submitRequest revalide le questionnaire complet", () => {
  it("refuse un brouillon dont un bloc est incomplet ou un champ conditionnel requis manque", async () => {
    session.current = await createUser("client")
    const { type, group, fields } = await sarlType()
    const draft = await createRequest({
      documentTypeId: type.publicId,
      values: [
        { fieldId: fields.forme.id, value: "SA" },
        { fieldId: fields.nom.id, itemIndex: 0, value: "Awa" },
        { fieldId: fields.nom.id, itemIndex: 1, value: "Koffi" },
      ],
      groupCounts: [{ groupId: group.id, count: 2 }],
      submit: false,
    })
    if (!draft.ok) throw new Error(draft.error)
    // Forme SA : le capital devient obligatoire.
    expect(await submitRequest(draft.data.id)).toEqual({ ok: false, error: "Le champ « Capital » est obligatoire" })
  })
})

describe("adminSaveQuestionnaire", () => {
  const questionnaire = {
    steps: [
      { ref: "a", title: "Société" },
      { ref: "b", title: "Associés" },
    ],
    groups: [{ ref: "g", stepRef: "b", key: "associes", label: "Associés", itemLabel: "Associé", minItems: 1, maxItems: 5, sortOrder: 10 }],
    fields: [
      { stepRef: "a", label: "Forme", fieldKey: "forme", fieldType: "select", options: ["SARL", "SA"], required: true, sortOrder: 10 },
      {
        stepRef: "a",
        label: "Capital",
        fieldKey: "capital",
        fieldType: "amount",
        required: true,
        sortOrder: 20,
        visibleIf: { fieldKey: "forme", operator: "equals", value: "SA" },
      },
      { stepRef: "b", groupRef: "g", label: "Nom", fieldKey: "nom", fieldType: "text", required: true, sortOrder: 10 },
      { stepRef: "b", groupRef: "g", label: "Pièce", fieldKey: "piece", fieldType: "file", required: true, phase: "documents", sortOrder: 20 },
    ],
  }

  it("crée étapes, blocs et champs, puis les met à jour sans changer leurs identifiants", async () => {
    session.current = await createUser("admin")
    const type = await createDocumentType(0)
    expect(await adminSaveQuestionnaire(type.publicId, questionnaire)).toEqual({ ok: true, data: undefined })

    const steps = await db.select().from(documentStep).where(eq(documentStep.documentTypeId, type.id)).orderBy(documentStep.sortOrder)
    const [group] = await db.select().from(documentFieldGroup).where(eq(documentFieldGroup.documentTypeId, type.id))
    const fields = await db.select().from(documentField).where(eq(documentField.documentTypeId, type.id))
    expect(steps.map((s) => s.title)).toEqual(["Société", "Associés"])
    expect(group).toMatchObject({ key: "associes", stepId: steps[1].id, minItems: 1, maxItems: 5 })
    const byKey = Object.fromEntries(fields.map((f) => [f.fieldKey, f]))
    expect(byKey.capital).toMatchObject({ stepId: steps[0].id, groupId: null, visibleIf: { fieldKey: "forme", operator: "equals", value: "SA" } })
    expect(byKey.piece).toMatchObject({ stepId: steps[1].id, groupId: group.id, phase: "documents" })

    // Réordonner les étapes et renommer un champ : mêmes identifiants.
    const second = {
      steps: [
        { ref: "x", id: steps[1].id, title: "Les associés" },
        { ref: "y", id: steps[0].id, title: "La société" },
      ],
      groups: [{ ...questionnaire.groups[0], ref: "g", id: group.id, stepRef: "x" }],
      fields: [
        { ...questionnaire.fields[2], id: byKey.nom.id, stepRef: "x", label: "Nom complet" },
        { ...questionnaire.fields[3], id: byKey.piece.id, stepRef: "x" },
        { ...questionnaire.fields[0], id: byKey.forme.id, stepRef: "y" },
      ],
    }
    expect((await adminSaveQuestionnaire(type.publicId, second)).ok).toBe(true)
    const after = await db.select().from(documentStep).where(eq(documentStep.documentTypeId, type.id)).orderBy(documentStep.sortOrder)
    expect(after.map((s) => [s.id, s.title])).toEqual([
      [steps[1].id, "Les associés"],
      [steps[0].id, "La société"],
    ])
    const [renamed] = await db.select().from(documentField).where(eq(documentField.id, byKey.nom.id))
    expect(renamed.label).toBe("Nom complet")
    // « capital », jamais utilisé, est supprimé.
    expect(await db.select().from(documentField).where(eq(documentField.id, byKey.capital.id))).toHaveLength(0)

    const [log] = await db.select().from(auditLog).where(eq(auditLog.action, "DOCUMENT_FIELDS_UPDATED")).limit(1)
    expect(log).toBeDefined()
  })

  it("archive bloc, étape et champs retirés qui ont déjà servi ; supprime le reste", async () => {
    session.current = await createUser("admin")
    const client = await createUser("client")
    const type = await createDocumentType(0)
    expect((await adminSaveQuestionnaire(type.publicId, questionnaire)).ok).toBe(true)
    const fields = await db.select().from(documentField).where(eq(documentField.documentTypeId, type.id))
    const nom = fields.find((f) => f.fieldKey === "nom")!
    const req = await insertRequest(client.id, type.id)
    await db.insert(requestValue).values({ requestId: req.id, fieldId: nom.id, fieldKey: "nom", itemIndex: 0, value: "Awa" })

    // Ne garder que l'étape « Société » et le champ « forme ».
    const [societe] = await db.select().from(documentStep).where(and(eq(documentStep.documentTypeId, type.id), eq(documentStep.title, "Société")))
    const forme = fields.find((f) => f.fieldKey === "forme")!
    const result = await adminSaveQuestionnaire(type.publicId, {
      steps: [{ ref: "a", id: societe.id, title: "Société" }],
      groups: [],
      fields: [{ ...questionnaire.fields[0], id: forme.id }],
    })
    expect(result.ok).toBe(true)

    const [group] = await db.select().from(documentFieldGroup).where(eq(documentFieldGroup.documentTypeId, type.id))
    const steps = await db.select().from(documentStep).where(eq(documentStep.documentTypeId, type.id))
    const remaining = await db.select().from(documentField).where(eq(documentField.documentTypeId, type.id))
    expect(group.archived).toBe(true)
    expect(steps.filter((s) => s.archived).map((s) => s.title)).toEqual(["Associés"])
    expect(remaining.map((f) => [f.fieldKey, f.archived]).sort()).toEqual([
      ["forme", false],
      ["nom", true],
    ])

    // Un nouveau bloc peut reprendre la clé du bloc archivé.
    const again = await adminSaveQuestionnaire(type.publicId, {
      steps: [{ ref: "a", id: societe.id, title: "Société" }],
      groups: [{ ...questionnaire.groups[0], stepRef: "a" }],
      fields: [{ ...questionnaire.fields[0], id: forme.id }, { ...questionnaire.fields[2], stepRef: "a" }],
    })
    expect(again.ok).toBe(true)
  })

  it("refuse une condition incohérente, un identifiant étranger et un non-admin", async () => {
    const type = await createDocumentType(0)
    const other = await createDocumentType(0)
    session.current = await createUser("admin")
    expect((await adminSaveQuestionnaire(other.publicId, questionnaire)).ok).toBe(true)
    const [foreignStep] = await db.select().from(documentStep).where(eq(documentStep.documentTypeId, other.id)).limit(1)

    const badCondition = {
      ...questionnaire,
      fields: questionnaire.fields.map((f) => (f.fieldKey === "forme" ? { ...f, visibleIf: { fieldKey: "capital", operator: "filled" } } : f)),
    }
    const res = await adminSaveQuestionnaire(type.publicId, badCondition)
    expect(!res.ok && res.error).toMatch(/placé avant/)

    const foreign = { ...questionnaire, steps: [{ ...questionnaire.steps[0], id: foreignStep.id }, questionnaire.steps[1]] }
    expect(await adminSaveQuestionnaire(type.publicId, foreign)).toEqual({ ok: false, error: "Étape inconnue pour cette démarche" })

    session.current = await createUser("agent")
    expect((await adminSaveQuestionnaire(type.publicId, questionnaire)).ok).toBe(false)
    expect(await db.select().from(documentStep).where(eq(documentStep.documentTypeId, type.id))).toHaveLength(0)
  })
})
