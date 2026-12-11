import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { auditLog, documentField, request, requestValue } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { createRequest, submitRequest } from "@/app/actions/requests"
import { adminUpdateRequestStatus, adminUpdateUserRole } from "@/app/actions/admin"
import { adminSaveQuestionnaire } from "@/app/actions/questionnaire"
import { addField, createDocumentType, createRequest as insertRequest, createUser, resetDatabase, type TestUser } from "./helpers"

/** UUID valide qui ne correspond à aucune ligne. */
const MISSING_ID = "00000000-0000-4000-8000-000000000000"

// Session simulée : chaque test choisit l'utilisateur connecté.
const session = vi.hoisted(() => ({ current: null as null | TestUser }))
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => session.current,
  requireUser: async () => {
    const { ActionError } = await import("@/lib/action-error")
    if (!session.current) throw new ActionError("Vous devez être connecté")
    return session.current
  },
}))


beforeEach(async () => {
  await resetDatabase()
  session.current = null
})

describe("contrôle d'accès", () => {
  it("refuse un visiteur anonyme", async () => {
    expect(await createRequest({ documentTypeId: MISSING_ID, values: [], submit: false })).toEqual({
      ok: false,
      error: "Vous devez être connecté",
    })
  })

  it("refuse les actions du back-office à un client", async () => {
    session.current = await createUser("client")
    const result = await adminUpdateRequestStatus(MISSING_ID, "completed", "")
    expect(result.ok).toBe(false)
  })

  it("exige la 2FA du personnel", async () => {
    session.current = { ...(await createUser("agent")), twoFactorEnabled: false }
    const result = await adminUpdateRequestStatus(MISSING_ID, "in_review", "")
    expect(!result.ok && result.error).toMatch(/deux étapes/)
  })

  it("refuse un rôle inconnu et la modification de son propre rôle", async () => {
    const admin = await createUser("admin")
    const target = await createUser("client")
    session.current = admin
    expect((await adminUpdateUserRole(target.id, "superadmin")).ok).toBe(false)
    expect((await adminUpdateUserRole(admin.id, "client")).ok).toBe(false)
    expect((await adminUpdateUserRole(target.id, "agent")).ok).toBe(true)
    const logs = await db.select().from(auditLog).where(eq(auditLog.action, "USER_ROLE_CHANGED"))
    expect(logs).toHaveLength(1)
  })
})

describe("createRequest", () => {
  it("refuse un champ d'une autre démarche", async () => {
    session.current = await createUser("client")
    const type = await createDocumentType(0)
    const other = await createDocumentType(0)
    const foreign = await addField(other.id)
    const result = await createRequest({
      documentTypeId: type.publicId,
      values: [{ fieldId: foreign.id, value: "x" }],
      submit: false,
    })
    expect(result).toEqual({ ok: false, error: "Champ inconnu pour cette démarche" })
  })

  it("ignore une pièce jointe à la création : les pièces sont déposées après le paiement (D1)", async () => {
    session.current = await createUser("client")
    const type = await createDocumentType(0)
    const file = await addField(type.id, { fieldType: "file", required: false })
    const result = await createRequest({
      documentTypeId: type.publicId,
      values: [{ fieldId: file.id, fileUrl: "https://x.private.blob.vercel-storage.com/requests/autre/x.pdf" }],
      submit: false,
    })
    expect(result.ok).toBe(true)
    expect(await db.select().from(requestValue)).toHaveLength(0)
  })

  it("refuse une option de liste non proposée", async () => {
    session.current = await createUser("client")
    const type = await createDocumentType(0)
    const select = await addField(type.id, { fieldType: "select", options: ["SARL", "SA"] })
    const result = await createRequest({ documentTypeId: type.publicId, values: [{ fieldId: select.id, value: "GIE" }], submit: true })
    expect(!result.ok && result.error).toMatch(/non proposée/)
  })

  it("exige les champs obligatoires à la soumission", async () => {
    session.current = await createUser("client")
    const type = await createDocumentType(0)
    await addField(type.id, { label: "Nom complet" })
    const result = await createRequest({ documentTypeId: type.publicId, values: [], submit: true })
    expect(result).toEqual({ ok: false, error: "Le champ « Nom complet » est obligatoire" })
  })

  it("soumet directement une démarche gratuite, garde en brouillon une payante", async () => {
    session.current = await createUser("client")
    const free = await createDocumentType(0)
    const paid = await createDocumentType(5000)

    const a = await createRequest({ documentTypeId: free.publicId, values: [], submit: true })
    const b = await createRequest({ documentTypeId: paid.publicId, values: [], submit: true })
    if (!a.ok || !b.ok) throw new Error("création impossible")
    expect(b.data.paymentUrl).toContain("/dashboard/paiement/")

    const [ra] = await db.select().from(request).where(eq(request.publicId, a.data.id))
    const [rb] = await db.select().from(request).where(eq(request.publicId, b.data.id))
    expect(ra.status).toBe("submitted")
    expect(rb).toMatchObject({ status: "draft", paymentStatus: "pending" })
  })

  it("ne permet pas de soumettre la demande d'un autre client", async () => {
    const owner = await createUser("client")
    const type = await createDocumentType(0)
    const req = await insertRequest(owner.id, type.id)
    session.current = await createUser("client")
    expect(await submitRequest(req.publicId)).toEqual({ ok: false, error: "Demande introuvable" })
  })
})

describe("back-office", () => {
  it("applique les transitions de statut", async () => {
    session.current = await createUser("agent")
    const client = await createUser("client")
    const type = await createDocumentType(0)
    const req = await insertRequest(client.id, type.id, "submitted")

    expect((await adminUpdateRequestStatus(req.publicId, "completed", "")).ok).toBe(false)
    expect((await adminUpdateRequestStatus(req.publicId, "in_review", "")).ok).toBe(true)
    // Sans document final, « Terminée » exige la clôture explicite « sans document » (voir deliverables.test.ts).
    expect((await adminUpdateRequestStatus(req.publicId, "completed", "Remis au guichet", { withoutDocument: true })).ok).toBe(true)
    expect((await adminUpdateRequestStatus(req.publicId, "in_review", "")).ok).toBe(false)
  })

  it("archive un champ déjà utilisé au lieu de le supprimer", async () => {
    session.current = await createUser("admin")
    const client = await createUser("client")
    const type = await createDocumentType(0)
    const used = await addField(type.id, { fieldKey: "used", sortOrder: 1 })
    const unused = await addField(type.id, { fieldKey: "unused", sortOrder: 2 })
    const req = await insertRequest(client.id, type.id)
    await db.insert(requestValue).values({ requestId: req.id, fieldId: used.id, fieldKey: "used", value: "x" })

    const result = await adminSaveQuestionnaire(type.publicId, {
      steps: [{ ref: "s", title: "Informations" }],
      fields: [{ stepRef: "s", label: "Nouveau", fieldKey: "nouveau", fieldType: "text", required: false, sortOrder: 3 }],
    })
    expect(result.ok).toBe(true)
    const fields = await db.select().from(documentField).where(eq(documentField.documentTypeId, type.id))
    expect(fields.find((f) => f.id === used.id)?.archived).toBe(true)
    expect(fields.find((f) => f.id === unused.id)).toBeUndefined()
    expect(fields.filter((f) => !f.archived).map((f) => f.fieldKey)).toEqual(["nouveau"])
  })
})
