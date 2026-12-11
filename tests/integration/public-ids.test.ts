import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { obligation, request, requestValue } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { adminUpdateRequestStatus } from "@/app/actions/admin"
import { deleteObligationAction, saveCompanyAction, saveObligationAction, setObligationDoneAction } from "@/app/actions/company"
import { createRequest as createRequestAction, submitRequest } from "@/app/actions/requests"
import { cancelSubscriptionAction } from "@/app/actions/subscription"
import { GET as downloadDocument } from "@/app/api/documents/[id]/route"
import { notifyRequestStatusChanged } from "@/lib/notifications"
import {
  createDocumentType,
  createRequest,
  createSubscription,
  createUser,
  resetDatabase,
  type TestUser,
} from "./helpers"

const session = vi.hoisted(() => ({ current: null as null | TestUser }))
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => session.current,
  requireUser: async () => {
    const { ActionError } = await import("@/lib/action-error")
    if (!session.current) throw new ActionError("Vous devez être connecté")
    return session.current
  },
}))
vi.mock("@/lib/notifications", () => ({
  notifyRequestStatusChanged: vi.fn(async () => undefined),
  notifyLegalAdviceAnswered: vi.fn(async () => undefined),
  notifyPaymentConfirmed: vi.fn(async () => undefined),
  notifyDeliverableAvailable: vi.fn(async () => undefined),
}))

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

beforeEach(async () => {
  await resetDatabase()
  session.current = null
  vi.clearAllMocks()
})

function documentRequest(id: string) {
  return downloadDocument(new Request(`http://localhost/api/documents/${id}`), { params: Promise.resolve({ id }) })
}

describe("identifiants publics", () => {
  it("la base attribue un UUID v4 distinct à chaque ligne", async () => {
    const client = await createUser("client")
    const type = await createDocumentType(0)
    const a = await createRequest(client.id, type.id)
    const b = await createRequest(client.id, type.id)
    expect(a.publicId).toMatch(UUID)
    expect(b.publicId).toMatch(UUID)
    expect(a.publicId).not.toBe(b.publicId)
  })

  it("createRequest renvoie l'UUID public, jamais l'id interne", async () => {
    session.current = await createUser("client")
    const type = await createDocumentType(0)
    const result = await createRequestAction({ documentTypeId: type.publicId, values: [], submit: false })
    if (!result.ok) throw new Error(result.error)
    expect(result.data.id).toMatch(UUID)
    const [row] = await db.select().from(request).where(eq(request.publicId, result.data.id))
    expect(row.documentTypeId).toBe(type.id)
  })

  it("refuse un identifiant numérique (ancien lien ou appel forgé)", async () => {
    const client = await createUser("client")
    const type = await createDocumentType(0)
    const req = await createRequest(client.id, type.id, "submitted")

    session.current = await createUser("agent")
    expect(await adminUpdateRequestStatus(String(req.id), "in_review", "")).toEqual({
      ok: false,
      error: "Identifiant invalide",
    })
    session.current = client
    expect((await submitRequest(String(req.id))).ok).toBe(false)
    // Id numérique, comme un appel forgé (l'action reçoit `unknown`).
    expect((await createRequestAction({ documentTypeId: type.id, values: [], submit: false })).ok).toBe(false)
  })

  it("garde le contrôle d'appartenance avec un UUID valide d'un autre client", async () => {
    const owner = await createUser("client")
    const { company: ownerCompany, subscription: ownerSub } = await createSubscription(owner.id, "active")
    const [due] = await db
      .insert(obligation)
      .values({ companyId: ownerCompany.id, title: "TVA", dueDate: new Date() })
      .returning()

    session.current = await createUser("client")
    expect(await cancelSubscriptionAction(ownerSub.publicId)).toEqual({
      ok: false,
      error: "Abonnement introuvable ou déjà résilié",
    })
    expect(await setObligationDoneAction(due.publicId, true)).toEqual({ ok: false, error: "Obligation introuvable" })
    expect(await deleteObligationAction(due.publicId)).toEqual({ ok: false, error: "Obligation introuvable" })
    expect(
      await saveObligationAction({
        companyId: ownerCompany.publicId,
        title: "Intrusion",
        category: "Fiscale",
        dueDate: "2027-01-31",
      })
    ).toEqual({ ok: false, error: "Entreprise introuvable" })
    expect(await db.select().from(obligation)).toHaveLength(1)

    session.current = owner
    expect((await setObligationDoneAction(due.publicId, true)).ok).toBe(true)
  })

  it("crée et modifie une entreprise et ses échéances par UUID", async () => {
    session.current = await createUser("client")
    const company = { name: "Afrique Tech", legalForm: "SARL", status: "active", capital: 1_000_000 } as const
    const created = await saveCompanyAction(company)
    if (!created.ok) throw new Error(created.error)
    expect(created.data.id).toMatch(UUID)
    const updated = await saveCompanyAction({ ...company, id: created.data.id, name: "Afrique Tech SARL" })
    expect(updated).toEqual({ ok: true, data: { id: created.data.id } })

    const due = { companyId: created.data.id, title: "TVA", category: "Fiscale", dueDate: "2027-01-31" } as const
    expect((await saveObligationAction(due)).ok).toBe(true)
    const [row] = await db.select().from(obligation)
    expect((await saveObligationAction({ ...due, id: row.publicId, title: "TVA de janvier" })).ok).toBe(true)
    expect((await db.select().from(obligation))[0].title).toBe("TVA de janvier")
    expect((await deleteObligationAction(row.publicId)).ok).toBe(true)
    expect(await db.select().from(obligation)).toHaveLength(0)
  })

  it("met l'UUID public dans le lien de l'e-mail de changement de statut", async () => {
    const client = await createUser("client")
    const type = await createDocumentType(0)
    const req = await createRequest(client.id, type.id, "submitted")
    session.current = await createUser("agent")
    expect((await adminUpdateRequestStatus(req.publicId, "in_review", "")).ok).toBe(true)
    expect(notifyRequestStatusChanged).toHaveBeenCalledWith(expect.objectContaining({ requestPublicId: req.publicId }))
  })
})

describe("téléchargement de document", () => {
  async function storedDocument() {
    const owner = await createUser("client")
    const type = await createDocumentType(0)
    const req = await createRequest(owner.id, type.id)
    const [doc] = await db
      .insert(requestValue)
      .values({
        requestId: req.id,
        fieldId: 1,
        fieldKey: "piece",
        fileUrl: `https://x.private.blob.vercel-storage.com/requests/${owner.id}/a.pdf`,
        fileName: "a.pdf",
      })
      .returning()
    return { owner, doc }
  }

  it("renvoie 404 pour un ancien lien numérique ou un identifiant malformé", async () => {
    const { owner, doc } = await storedDocument()
    session.current = owner
    expect((await documentRequest(String(doc.id))).status).toBe(404)
    expect((await documentRequest("pas-un-uuid")).status).toBe(404)
  })

  it("renvoie 404 au client qui n'est pas propriétaire, même avec le bon UUID", async () => {
    const { doc } = await storedDocument()
    session.current = await createUser("client")
    expect((await documentRequest(doc.publicId)).status).toBe(404)
  })
})
