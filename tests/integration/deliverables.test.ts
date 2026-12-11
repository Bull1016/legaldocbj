import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { auditLog, request, requestDeliverable, requestEvent } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { addDeliverableAction, archiveDeliverableAction } from "@/app/actions/deliverables"
import { adminUpdateRequestStatus } from "@/app/actions/admin"
import { GET as downloadDocument } from "@/app/api/documents/[id]/route"
import { POST as uploadToken } from "@/app/api/uploads/route"
import { GET as retentionCron } from "@/app/api/cron/data-retention/route"
import { notifyDeliverableAvailable, notifyRequestStatusChanged } from "@/lib/notifications"
import { createDocumentType, createRequest, createUser, resetDatabase, type TestUser } from "./helpers"

const BLOB_HOST = "https://store.private.blob.vercel-storage.com"
const PDF_HEADER = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37])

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
  notifyDeliverableAvailable: vi.fn(async () => undefined),
  notifyLegalAdviceAnswered: vi.fn(async () => undefined),
  notifyPaymentConfirmed: vi.fn(async () => undefined),
}))

// Store Vercel Blob simulé : chaque URL renvoie un PDF valide, sauf réglage contraire.
const blobStore = vi.hoisted(() => ({
  contentType: "application/pdf",
  header: null as Uint8Array | null,
  deleted: [] as string[],
}))
vi.mock("@vercel/blob", () => ({
  get: vi.fn(async () => {
    const bytes = blobStore.header ?? PDF_HEADER
    return {
      statusCode: 200,
      blob: { contentType: blobStore.contentType, size: 1234 },
      stream: new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(bytes)
          controller.close()
        },
      }),
    }
  }),
  del: vi.fn(async (url: string) => {
    blobStore.deleted.push(url)
  }),
}))
// Jeton de téléversement : on n'exécute que notre contrôle d'accès (onBeforeGenerateToken).
vi.mock("@vercel/blob/client", () => ({
  handleUpload: async ({
    body,
    onBeforeGenerateToken,
  }: {
    body: { payload: { pathname: string } }
    onBeforeGenerateToken: (pathname: string) => Promise<{ allowedContentTypes: string[] }>
  }) => {
    const options = await onBeforeGenerateToken(body.payload.pathname)
    return { type: "blob.generate-client-token", clientToken: "test", allowedContentTypes: options.allowedContentTypes }
  },
}))

beforeEach(async () => {
  await resetDatabase()
  session.current = null
  blobStore.contentType = "application/pdf"
  blobStore.header = null
  blobStore.deleted = []
  vi.clearAllMocks()
})

async function setup(status = "in_review") {
  const client = await createUser("client")
  const agent = await createUser("agent")
  const type = await createDocumentType(0)
  const req = await createRequest(client.id, type.id, status)
  return { client, agent, req }
}

function blobUrl(requestPublicId: string, name = "statuts.pdf") {
  return `${BLOB_HOST}/deliverables/${requestPublicId}/${crypto.randomUUID()}-${name}`
}

async function addAs(user: TestUser, requestPublicId: string, label = "Extrait RCCM") {
  session.current = user
  return addDeliverableAction({ requestId: requestPublicId, label, fileUrl: blobUrl(requestPublicId), fileName: "rccm.pdf" })
}

function download(id: string) {
  return downloadDocument(new Request(`http://localhost/api/documents/${id}`), { params: Promise.resolve({ id }) })
}

function tokenRequest(pathname: string) {
  return uploadToken(
    new Request("http://localhost/api/uploads", {
      method: "POST",
      body: JSON.stringify({ type: "blob.generate-client-token", payload: { pathname, clientPayload: null, multipart: false } }),
    })
  )
}

describe("dépôt d'un document final", () => {
  it("l'agent dépose un document : ligne, événement et audit écrits", async () => {
    const { agent, req } = await setup()
    const result = await addAs(agent, req.publicId)
    expect(result.ok).toBe(true)

    const rows = await db.select().from(requestDeliverable).where(eq(requestDeliverable.requestId, req.id))
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ label: "Extrait RCCM", contentType: "application/pdf", size: 1234, uploadedBy: agent.id })

    const events = await db.select().from(requestEvent).where(eq(requestEvent.requestId, req.id))
    expect(events.map((e) => e.type)).toContain("deliverable_added")
    const logs = await db.select().from(auditLog).where(eq(auditLog.action, "DELIVERABLE_ADDED"))
    expect(logs).toHaveLength(1)
    // Demande pas encore terminée : pas d'e-mail.
    expect(notifyDeliverableAvailable).not.toHaveBeenCalled()
  })

  it("refuse un client, même propriétaire de la demande", async () => {
    const { client, req } = await setup()
    const result = await addAs(client, req.publicId)
    expect(result.ok).toBe(false)
    expect(await db.select().from(requestDeliverable)).toHaveLength(0)
  })

  it("refuse un blob d'une autre demande ou hors du préfixe des livrables", async () => {
    const { agent, req } = await setup()
    const other = await setup()
    session.current = agent
    const foreign = await addDeliverableAction({
      requestId: req.publicId,
      label: "Statuts",
      fileUrl: blobUrl(other.req.publicId),
      fileName: "statuts.pdf",
    })
    expect(foreign.ok).toBe(false)
    const clientBlob = await addDeliverableAction({
      requestId: req.publicId,
      label: "Statuts",
      fileUrl: `${BLOB_HOST}/requests/${other.client.id}/x.pdf`,
      fileName: "statuts.pdf",
    })
    expect(clientBlob.ok).toBe(false)
  })

  it("refuse un fichier dont le contenu ne correspond pas au type annoncé", async () => {
    const { agent, req } = await setup()
    blobStore.header = new TextEncoder().encode("<html><script>")
    const result = await addAs(agent, req.publicId)
    expect(!result.ok && result.error).toMatch(/ne correspond pas/)
  })

  it("accepte un Word (.docx) dont l'en-tête est une archive ZIP", async () => {
    const { agent, req } = await setup()
    blobStore.contentType = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    blobStore.header = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00])
    expect((await addAs(agent, req.publicId)).ok).toBe(true)
  })

  it("refuse le dépôt sur un brouillon ou une demande rejetée", async () => {
    const draft = await setup("draft")
    expect((await addAs(draft.agent, draft.req.publicId)).ok).toBe(false)
    const rejected = await setup("rejected")
    expect((await addAs(rejected.agent, rejected.req.publicId)).ok).toBe(false)
  })

  it("prévient le client quand le document arrive sur une demande déjà terminée", async () => {
    const { agent, req } = await setup("completed")
    expect((await addAs(agent, req.publicId, "Statuts signés")).ok).toBe(true)
    expect(notifyDeliverableAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ requestPublicId: req.publicId, labels: ["Statuts signés"] })
    )
  })
})

describe("passage à « Terminée »", () => {
  it("est refusé sans document final", async () => {
    const { agent, req } = await setup()
    session.current = agent
    const result = await adminUpdateRequestStatus(req.publicId, "completed", "")
    expect(!result.ok && result.error).toMatch(/au moins un document/)
    const [row] = await db.select().from(request).where(eq(request.id, req.id))
    expect(row.status).toBe("in_review")
  })

  it("« Terminée sans document » exige un motif", async () => {
    const { agent, req } = await setup()
    session.current = agent
    const noReason = await adminUpdateRequestStatus(req.publicId, "completed", "", { withoutDocument: true })
    expect(!noReason.ok && noReason.error).toMatch(/motif/)

    const ok = await adminUpdateRequestStatus(req.publicId, "completed", "Attestation remise en main propre", {
      withoutDocument: true,
    })
    expect(ok.ok).toBe(true)
    const events = await db.select().from(requestEvent).where(eq(requestEvent.requestId, req.id))
    expect(events.some((e) => e.message === "Terminée sans document : Attestation remise en main propre")).toBe(true)
    expect(notifyRequestStatusChanged).toHaveBeenCalled()
    expect(notifyDeliverableAvailable).not.toHaveBeenCalled()
  })

  it("est accepté avec un document et annonce les documents au client", async () => {
    const { agent, req } = await setup()
    await addAs(agent, req.publicId, "Extrait RCCM")
    const result = await adminUpdateRequestStatus(req.publicId, "completed", "Bonne réception")
    expect(result.ok).toBe(true)
    expect(notifyDeliverableAvailable).toHaveBeenCalledWith(
      expect.objectContaining({ labels: ["Extrait RCCM"], message: "Bonne réception" })
    )
    expect(notifyRequestStatusChanged).not.toHaveBeenCalled()
    const [log] = await db.select().from(auditLog).where(eq(auditLog.action, "REQUEST_STATUS_CHANGED"))
    expect(JSON.parse(log.details ?? "{}")).toMatchObject({ to: "completed", deliverables: 1, withoutDocument: false })
  })

  it("un document retiré ne compte plus", async () => {
    const { agent, req } = await setup()
    const added = await addAs(agent, req.publicId)
    if (!added.ok) throw new Error(added.error)
    expect((await archiveDeliverableAction(added.data.id)).ok).toBe(true)
    expect((await adminUpdateRequestStatus(req.publicId, "completed", "")).ok).toBe(false)
  })
})

describe("retrait d'un document final", () => {
  it("archive sans supprimer et journalise", async () => {
    const { agent, req } = await setup()
    const added = await addAs(agent, req.publicId)
    if (!added.ok) throw new Error(added.error)
    expect((await archiveDeliverableAction(added.data.id)).ok).toBe(true)

    const [row] = await db.select().from(requestDeliverable).where(eq(requestDeliverable.publicId, added.data.id))
    expect(row.archivedAt).not.toBeNull()
    expect(row.archivedBy).toBe(agent.id)
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "DELIVERABLE_ARCHIVED"))).toHaveLength(1)
    expect((await archiveDeliverableAction(added.data.id)).ok).toBe(false)
  })

  it("refuse de retirer le dernier document d'une demande terminée", async () => {
    const { agent, req } = await setup()
    const first = await addAs(agent, req.publicId, "Statuts")
    if (!first.ok) throw new Error(first.error)
    await adminUpdateRequestStatus(req.publicId, "completed", "")
    expect((await archiveDeliverableAction(first.data.id)).ok).toBe(false)

    // Remplacement : on dépose d'abord le nouveau, puis on retire l'ancien.
    await addAs(agent, req.publicId, "Statuts (version corrigée)")
    expect((await archiveDeliverableAction(first.data.id)).ok).toBe(true)
  })

  it("est refusé à un client", async () => {
    const { agent, client, req } = await setup()
    const added = await addAs(agent, req.publicId)
    if (!added.ok) throw new Error(added.error)
    session.current = client
    expect((await archiveDeliverableAction(added.data.id)).ok).toBe(false)
  })
})

describe("téléchargement d'un document final", () => {
  it("le client propriétaire télécharge, en pièce jointe et journalisé", async () => {
    const { agent, client, req } = await setup()
    const added = await addAs(agent, req.publicId)
    if (!added.ok) throw new Error(added.error)

    session.current = client
    const res = await download(added.data.id)
    expect(res.status).toBe(200)
    expect(res.headers.get("content-disposition")).toMatch(/^attachment;/)
    expect(res.headers.get("content-security-policy")).toContain("sandbox")
    const logs = await db.select().from(auditLog).where(eq(auditLog.action, "DELIVERABLE_ACCESSED"))
    expect(logs).toHaveLength(1)
    expect(logs[0].actorId).toBe(client.id)
  })

  it("un autre client est refusé (404)", async () => {
    const { agent, req } = await setup()
    const added = await addAs(agent, req.publicId)
    if (!added.ok) throw new Error(added.error)
    session.current = await createUser("client", "Intrus")
    expect((await download(added.data.id)).status).toBe(404)
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "DELIVERABLE_ACCESSED"))).toHaveLength(0)
  })

  it("un agent est autorisé", async () => {
    const { agent, req } = await setup()
    const added = await addAs(agent, req.publicId)
    if (!added.ok) throw new Error(added.error)
    session.current = await createUser("agent", "Autre agent")
    expect((await download(added.data.id)).status).toBe(200)
  })

  it("un document retiré n'est plus servi au client, mais l'est au personnel", async () => {
    const { agent, client, req } = await setup()
    const added = await addAs(agent, req.publicId)
    if (!added.ok) throw new Error(added.error)
    await archiveDeliverableAction(added.data.id)

    session.current = client
    expect((await download(added.data.id)).status).toBe(404)
    session.current = agent
    expect((await download(added.data.id)).status).toBe(200)
  })
})

describe("jeton de téléversement des documents finaux", () => {
  it("le personnel peut écrire sous deliverables/{demande}/, Word compris", async () => {
    const { agent, req } = await setup()
    session.current = agent
    const res = await tokenRequest(`deliverables/${req.publicId}/x-statuts.docx`)
    expect(res.status).toBe(200)
    const body = await res.json()
    expect(body.allowedContentTypes).toContain(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
  })

  it("un client ne peut pas écrire sous deliverables/", async () => {
    const { client, req } = await setup()
    session.current = client
    expect((await tokenRequest(`deliverables/${req.publicId}/x.pdf`)).status).toBe(400)
  })

  it("refuse une demande inconnue ou un agent sans 2FA", async () => {
    const { agent, req } = await setup()
    session.current = agent
    expect((await tokenRequest("deliverables/00000000-0000-4000-8000-000000000000/x.pdf")).status).toBe(400)
    session.current = { ...agent, twoFactorEnabled: false }
    expect((await tokenRequest(`deliverables/${req.publicId}/x.pdf`)).status).toBe(400)
  })

  it("le client garde son préfixe, sans le Word", async () => {
    const { client } = await setup()
    session.current = client
    const res = await tokenRequest(`requests/${client.id}/x.pdf`)
    expect(res.status).toBe(200)
    expect((await res.json()).allowedContentTypes).not.toContain(
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    )
  })
})

describe("conservation des données", () => {
  it("purge les documents finaux des demandes clôturées depuis 5 ans, sauf legalHold", async () => {
    const { agent, req } = await setup()
    const held = await setup()
    await addAs(agent, req.publicId)
    await addAs(held.agent, held.req.publicId)

    const old = new Date()
    old.setUTCFullYear(old.getUTCFullYear() - 6)
    await db.update(request).set({ status: "completed", updatedAt: old }).where(eq(request.id, req.id))
    await db
      .update(request)
      .set({ status: "completed", updatedAt: old, legalHold: true })
      .where(eq(request.id, held.req.id))

    const res = await retentionCron(
      new Request("http://localhost/api/cron/data-retention", { headers: { authorization: "Bearer cron_test_secret" } })
    )
    expect(res.status).toBe(200)
    expect((await res.json()).deliverablesDeleted).toBe(1)
    expect(await db.select().from(requestDeliverable).where(eq(requestDeliverable.requestId, req.id))).toHaveLength(0)
    expect(await db.select().from(requestDeliverable).where(eq(requestDeliverable.requestId, held.req.id))).toHaveLength(1)
    expect(blobStore.deleted).toHaveLength(1)
  })
})
