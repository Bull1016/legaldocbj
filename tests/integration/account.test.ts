import { eq } from "drizzle-orm"
import { unzipSync, strFromU8 } from "fflate"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import {
  accountDeletionRequest,
  auditLog,
  company,
  invoice,
  legalAdvice,
  payment,
  request,
  requestMessage,
  requestValue,
  session as sessionTable,
  user,
} from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { adminAssignRequest, adminUpdateRequestStatus } from "@/app/actions/admin"
import { confirmAccountDeletionAction, requestAccountDeletionAction } from "@/app/actions/account"
import { sendRequestMessageAction } from "@/app/actions/messages"
import { GET as exportAccount } from "@/app/api/account/export/route"
import { GET as downloadDocument } from "@/app/api/documents/[id]/route"
import { GET as retentionCron } from "@/app/api/cron/data-retention/route"
import { adminGetRequestDetail, adminGetRequests } from "@/lib/admin-queries"
import { listConversations } from "@/lib/messages"
import { processPaymentSuccess, startRequestPayment } from "@/lib/fedapay"
import { createDocumentType, createRequest, createUser, resetDatabase, type TestUser } from "./helpers"

const session = vi.hoisted(() => ({ current: null as null | TestUser }))
vi.mock("@/lib/session", () => ({
  getSessionUser: async () => session.current,
  requireUser: async () => {
    const { ActionError } = await import("@/lib/action-error")
    if (!session.current) throw new ActionError("Vous devez être connecté")
    return session.current
  },
}))

const auth = vi.hoisted(() => ({ password: "bon-mot-de-passe" }))
vi.mock("@/lib/auth", () => ({
  auth: {
    api: {
      verifyPassword: vi.fn(async ({ body }: { body: { password: string } }) => {
        if (body.password !== auth.password) throw new Error("INVALID_PASSWORD")
        return { status: true }
      }),
    },
  },
}))
vi.mock("next/headers", () => ({ headers: async () => new Headers() }))

const mail = vi.hoisted(() => ({ tokens: [] as string[], deleted: [] as string[] }))
vi.mock("@/lib/notifications", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/notifications")>()),
  notifyAccountDeletionConfirmation: vi.fn(async ({ token }: { token: string }) => {
    mail.tokens.push(token)
  }),
  notifyAccountDeleted: vi.fn(async ({ to }: { to: string }) => {
    mail.deleted.push(to)
  }),
}))

const blobs = vi.hoisted(() => ({ deleted: [] as string[] }))
vi.mock("@vercel/blob", () => ({
  get: vi.fn(async (url: string) => ({
    statusCode: 200,
    stream: new Response(`contenu de ${url}`).body,
    blob: { contentType: "application/pdf" },
  })),
  del: vi.fn(async (urls: string | string[]) => {
    blobs.deleted.push(...(Array.isArray(urls) ? urls : [urls]))
  }),
}))

beforeEach(async () => {
  await resetDatabase()
  session.current = null
  mail.tokens = []
  mail.deleted = []
  blobs.deleted = []
})

const fileUrl = (userId: string, name: string) => `https://store.private.blob.vercel-storage.com/requests/${userId}/${name}`

describe("accès des agents (D9)", () => {
  async function setup() {
    const client = await createUser("client", "Awa Client")
    const agentA = await createUser("agent", "Agent A")
    const agentB = await createUser("agent", "Agent B")
    const admin = await createUser("admin", "Admin")
    const type = await createDocumentType(0)
    const mine = await createRequest(client.id, type.id, "submitted")
    const other = await createRequest(client.id, type.id, "submitted")
    const queue = await createRequest(client.id, type.id, "submitted")
    await db.update(request).set({ assignedTo: agentA.id }).where(eq(request.id, mine.id))
    await db.update(request).set({ assignedTo: agentB.id }).where(eq(request.id, other.id))
    return { client, agentA, agentB, admin, mine, other, queue }
  }

  it("un agent voit ses demandes et la file non assignée, pas celles d'un autre agent", async () => {
    const { agentA, admin, mine, other, queue } = await setup()
    session.current = agentA
    const refs = (await adminGetRequests()).map((r) => r.reference).sort()
    expect(refs).toEqual([mine.reference, queue.reference].sort())
    expect(await adminGetRequestDetail(other.publicId)).toBeNull()
    expect(await adminGetRequestDetail(queue.publicId)).not.toBeNull()

    session.current = admin
    expect(await adminGetRequests()).toHaveLength(3)
    expect(await adminGetRequestDetail(other.publicId)).not.toBeNull()
  })

  it("un agent ne traite ni n'écrit sur la demande d'un autre agent", async () => {
    const { agentA, other } = await setup()
    session.current = agentA
    expect(await adminUpdateRequestStatus(other.publicId, "in_review", "")).toEqual({ ok: false, error: "Demande introuvable" })
    expect(await adminAssignRequest(other.publicId, agentA.id)).toEqual({ ok: false, error: "Demande introuvable" })
    expect((await sendRequestMessageAction({ requestId: other.publicId, body: "Bonjour" })).ok).toBe(false)
  })

  it("un agent prend une demande de la file pour lui, jamais pour un autre", async () => {
    const { agentA, agentB, admin, queue } = await setup()
    session.current = agentA
    const toOther = await adminAssignRequest(queue.publicId, agentB.id)
    expect(toOther.ok).toBe(false)
    expect((await adminAssignRequest(queue.publicId, agentA.id)).ok).toBe(true)
    session.current = admin
    expect((await adminAssignRequest(queue.publicId, agentB.id)).ok).toBe(true)
  })

  it("documents et conversations d'une demande d'un autre agent : inaccessibles", async () => {
    const { client, agentA, agentB, other } = await setup()
    const [value] = await db
      .insert(requestValue)
      .values({ requestId: other.id, fieldId: 1, fieldKey: "piece", fileUrl: fileUrl(client.id, "cni.pdf"), fileName: "cni.pdf" })
      .returning()
    await db.insert(requestMessage).values({ requestId: other.id, authorId: client.id, authorRole: "client", body: "Bonjour" })

    session.current = agentA
    const denied = await downloadDocument(new Request(`http://localhost/api/documents/${value.publicId}`), {
      params: Promise.resolve({ id: value.publicId }),
    })
    expect(denied.status).toBe(404)
    expect(await listConversations({ staff: agentA })).toHaveLength(0)

    session.current = agentB
    const allowed = await downloadDocument(new Request(`http://localhost/api/documents/${value.publicId}`), {
      params: Promise.resolve({ id: value.publicId }),
    })
    expect(allowed.status).toBe(200)
    expect(await listConversations({ staff: agentB })).toHaveLength(1)
  })
})

/** Client avec une demande payée (puis terminée), une pièce, un message et une question. */
async function clientWithHistory(name = "Awa Client") {
  const client = await createUser("client", name)
  const type = await createDocumentType(5000)
  const req = await createRequest(client.id, type.id)
  const started = await startRequestPayment({ requestId: req.id, user: client })
  if (!started.success) throw new Error(started.error)
  await processPaymentSuccess({ reference: started.reference, transactionId: `T-${req.id}`, mode: "mtn" })
  await db.update(request).set({ status: "completed" }).where(eq(request.id, req.id))
  await db.insert(requestValue).values([
    { requestId: req.id, fieldId: 1, fieldKey: "nom", value: "Awa" },
    { requestId: req.id, fieldId: 2, fieldKey: "cni", fileUrl: fileUrl(client.id, "cni.pdf"), fileName: "cni.pdf" },
  ])
  await db.insert(requestMessage).values({ requestId: req.id, authorId: client.id, authorRole: "client", body: "Merci !" })
  await db.insert(legalAdvice).values({ userId: client.id, subject: "Bail", description: "Ma question" })
  await db.insert(company).values({ userId: client.id, name: "Awa SARL", legalForm: "SARL" })
  return { client, req, paymentReference: started.reference }
}

describe("export des données du compte", () => {
  it("archive JSON + fichiers du seul compte connecté, journalisée et limitée", async () => {
    const { client, req } = await clientWithHistory()
    await clientWithHistory("Autre client")
    session.current = client

    const response = await exportAccount(new Request("http://localhost/api/account/export"))
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/zip")
    const files = unzipSync(new Uint8Array(await response.arrayBuffer()))
    const data = JSON.parse(strFromU8(files["donnees.json"]))

    expect(data.profile).toMatchObject({ name: "Awa Client", email: client.email })
    expect(data.requests).toHaveLength(1)
    expect(data.requests[0]).toMatchObject({ reference: req.reference, messages: [{ from: "vous", body: "Merci !" }] })
    expect(data.legalAdvice).toHaveLength(1)
    expect(data.companies[0].name).toBe("Awa SARL")
    expect(data.invoices).toHaveLength(1)
    // Ni URL de blob ni identifiant interne dans le JSON.
    expect(JSON.stringify(data)).not.toContain("blob.vercel-storage.com")
    const piece = data.requests[0].answers.find((a: { fileName: string | null }) => a.fileName === "cni.pdf")
    expect(strFromU8(files[piece.file])).toContain("cni.pdf")

    const [audit] = await db.select().from(auditLog).where(eq(auditLog.action, "ACCOUNT_DATA_EXPORTED"))
    expect(audit.actorId).toBe(client.id)

    const again = await exportAccount(new Request("http://localhost/api/account/export"))
    expect(again.status).toBe(429)
  })

  it("refuse un visiteur non connecté", async () => {
    expect((await exportAccount(new Request("http://localhost/api/account/export"))).status).toBe(401)
  })
})

describe("suppression du compte", () => {
  it("mot de passe, lien e-mail, puis effacement et anonymisation ; reçus conservés", async () => {
    const { client, req, paymentReference } = await clientWithHistory()
    session.current = client

    expect(await requestAccountDeletionAction({ password: "faux" })).toEqual({ ok: false, error: "Mot de passe incorrect" })
    expect(mail.tokens).toHaveLength(0)

    const asked = await requestAccountDeletionAction({ password: auth.password })
    expect(asked).toEqual({ ok: true, data: { email: client.email } })
    expect(mail.tokens).toHaveLength(1)
    // Seule l'empreinte du jeton est stockée.
    const [pending] = await db.select().from(accountDeletionRequest).where(eq(accountDeletionRequest.userId, client.id))
    expect(pending.tokenHash).not.toBe(mail.tokens[0])

    session.current = null
    expect((await confirmAccountDeletionAction(mail.tokens[0])).ok).toBe(true)

    const [anonymized] = await db.select().from(user).where(eq(user.id, client.id))
    expect(anonymized.name).toBe("Compte anonymisé")
    expect(anonymized.email).toMatch(/^anonymized-.*@invalid\.local$/)
    expect(await db.select().from(sessionTable).where(eq(sessionTable.userId, client.id))).toHaveLength(0)
    expect(await db.select().from(requestValue).where(eq(requestValue.requestId, req.id))).toHaveLength(0)
    expect(await db.select().from(requestMessage).where(eq(requestMessage.requestId, req.id))).toHaveLength(0)
    expect(await db.select().from(legalAdvice).where(eq(legalAdvice.userId, client.id))).toHaveLength(0)
    expect(await db.select().from(company).where(eq(company.userId, client.id))).toHaveLength(0)
    expect(blobs.deleted).toEqual([fileUrl(client.id, "cni.pdf")])
    // Pièces comptables conservées (10 ans), avec la référence de la demande.
    const [kept] = await db.select().from(payment).where(eq(payment.reference, paymentReference))
    expect(kept.status).toBe("approved")
    expect(await db.select().from(invoice).where(eq(invoice.paymentId, kept.id))).toHaveLength(1)
    expect(await db.select().from(request).where(eq(request.id, req.id))).toHaveLength(1)
    expect(mail.deleted).toEqual([client.email])

    // Lien à usage unique.
    expect(await confirmAccountDeletionAction(mail.tokens[0])).toMatchObject({ ok: false })
  })

  it("conserve intacte une demande sous gel juridique", async () => {
    const { client, req } = await clientWithHistory()
    await db.update(request).set({ legalHold: true }).where(eq(request.id, req.id))
    session.current = client
    await requestAccountDeletionAction({ password: auth.password })
    expect((await confirmAccountDeletionAction(mail.tokens[0])).ok).toBe(true)
    expect(await db.select().from(requestValue).where(eq(requestValue.requestId, req.id))).toHaveLength(2)
    expect(await db.select().from(requestMessage).where(eq(requestMessage.requestId, req.id))).toHaveLength(1)
    expect(blobs.deleted).toEqual([])
  })

  it("refuse tant qu'une demande est en cours, pour le personnel et avec un lien expiré", async () => {
    const { client, req } = await clientWithHistory()
    await db.update(request).set({ status: "in_review" }).where(eq(request.id, req.id))
    session.current = client
    const blocked = await requestAccountDeletionAction({ password: auth.password })
    expect(blocked).toMatchObject({ ok: false, error: expect.stringContaining(req.reference) })

    session.current = await createUser("agent")
    expect(await requestAccountDeletionAction({ password: auth.password })).toMatchObject({
      ok: false,
      error: expect.stringContaining("personnel"),
    })

    await db.update(request).set({ status: "completed" }).where(eq(request.id, req.id))
    session.current = client
    await requestAccountDeletionAction({ password: auth.password })
    await db
      .update(accountDeletionRequest)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(accountDeletionRequest.userId, client.id))
    expect(await confirmAccountDeletionAction(mail.tokens[0])).toMatchObject({ ok: false, error: expect.stringContaining("plus valable") })
    const [still] = await db.select().from(user).where(eq(user.id, client.id))
    expect(still.name).toBe("Awa Client")
  })

  it("la tâche de conservation anonymise toujours les comptes inactifs", async () => {
    const old = await createUser("client", "Ancien client")
    await db.update(user).set({ updatedAt: new Date("2020-01-01") }).where(eq(user.id, old.id))
    const response = await retentionCron(
      new Request("http://localhost/api/cron/data-retention", { headers: { authorization: "Bearer cron_test_secret" } })
    )
    expect((await response.json()).accountsAnonymized).toBe(1)
    const [row] = await db.select().from(user).where(eq(user.id, old.id))
    expect(row.name).toBe("Compte anonymisé")
  })
})
