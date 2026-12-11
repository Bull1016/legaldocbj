import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { request, requestMessage, requestMessageNotification } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { markMessagesReadAction, sendRequestMessageAction } from "@/app/actions/messages"
import { GET as retentionCron } from "@/app/api/cron/data-retention/route"
import {
  claimMessageEmailSlot,
  countUnreadMessagesForClient,
  countUnreadMessagesForStaff,
  listConversations,
  listRequestMessages,
} from "@/lib/messages"
import { notifyNewRequestMessage } from "@/lib/notifications"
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
vi.mock("@/lib/notifications", () => ({
  notifyNewRequestMessage: vi.fn(async () => undefined),
}))

beforeEach(async () => {
  await resetDatabase()
  session.current = null
  vi.clearAllMocks()
})

/** Vue d'un admin : toutes les demandes (D9). */
const ADMIN_VIEWER = { id: "admin-viewer", role: "admin" }

async function setup(status = "submitted") {
  const client = await createUser("client", "Awa Client")
  const agent = await createUser("agent", "Koffi Agent")
  const type = await createDocumentType(0)
  const req = await createRequest(client.id, type.id, status)
  return { client, agent, req }
}

function sendAs(user: TestUser | null, requestId: string, body = "Bonjour, où en est ma demande ?") {
  session.current = user
  return sendRequestMessageAction({ requestId, body })
}

describe("envoi d'un message", () => {
  it("le client propriétaire écrit : message enregistré, lu de son côté, non lu du personnel", async () => {
    const { client, req } = await setup()
    const result = await sendAs(client, req.publicId, "  Bonjour\r\nmerci  ")
    expect(result.ok).toBe(true)

    const [row] = await db.select().from(requestMessage).where(eq(requestMessage.requestId, req.id))
    expect(row).toMatchObject({ authorId: client.id, authorRole: "client", body: "Bonjour\nmerci" })
    expect(row.readByClientAt).not.toBeNull()
    expect(row.readByStaffAt).toBeNull()
    expect(result.ok && result.data.id).toBe(row.publicId)
    expect(await countUnreadMessagesForStaff(ADMIN_VIEWER)).toBe(1)
  })

  it("un client ne peut pas écrire dans la demande d'un autre", async () => {
    const { req } = await setup()
    const intruder = await createUser("client", "Intrus")
    const result = await sendAs(intruder, req.publicId)
    expect(result).toEqual({ ok: false, error: "Demande introuvable" })
    expect(await db.select().from(requestMessage)).toHaveLength(0)
  })

  it("un visiteur non connecté est refusé", async () => {
    const { req } = await setup()
    expect(await sendAs(null, req.publicId)).toEqual({ ok: false, error: "Vous devez être connecté" })
  })

  it("un agent sans 2FA est refusé", async () => {
    const { agent, req } = await setup()
    const result = await sendAs({ ...agent, twoFactorEnabled: false }, req.publicId)
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).toMatch(/deux étapes/)
  })

  it("message vide ou trop long refusé", async () => {
    const { client, req } = await setup()
    expect(await sendAs(client, req.publicId, "   \n ")).toEqual({
      ok: false,
      error: "Écrivez votre message avant de l'envoyer",
    })
    const tooLong = await sendAs(client, req.publicId, "a".repeat(5001))
    expect(tooLong.ok).toBe(false)
    expect(!tooLong.ok && tooLong.error).toMatch(/trop long/)
    expect((await sendAs(client, req.publicId, "a".repeat(5000))).ok).toBe(true)
  })

  it("identifiant de demande invalide ou inconnu refusé", async () => {
    const { client } = await setup()
    expect((await sendAs(client, "12")).ok).toBe(false)
    expect(await sendAs(client, crypto.randomUUID())).toEqual({ ok: false, error: "Demande introuvable" })
  })

  it("fermé sur un brouillon, ouvert sur une demande terminée", async () => {
    const draft = await setup("draft")
    const closed = await sendAs(draft.client, draft.req.publicId)
    expect(closed.ok).toBe(false)
    expect(!closed.ok && closed.error).toMatch(/Soumettez votre demande/)

    const done = await setup("completed")
    expect((await sendAs(done.client, done.req.publicId)).ok).toBe(true)
  })

  it("limite d'envoi : au plus 10 messages en 10 minutes par auteur et par demande", async () => {
    const { client, req } = await setup()
    for (let i = 0; i < 10; i++) expect((await sendAs(client, req.publicId, `Message ${i}`)).ok).toBe(true)
    const blocked = await sendAs(client, req.publicId, "Encore un")
    expect(blocked.ok).toBe(false)
    expect(!blocked.ok && blocked.error).toMatch(/Trop de messages/)
  })

  it("le personnel qui répond marque comme lus les messages du client", async () => {
    const { client, agent, req } = await setup()
    await sendAs(client, req.publicId)
    expect(await countUnreadMessagesForStaff(ADMIN_VIEWER)).toBe(1)

    expect((await sendAs(agent, req.publicId, "Votre dossier est en cours.")).ok).toBe(true)
    expect(await countUnreadMessagesForStaff(ADMIN_VIEWER)).toBe(0)
    expect(await countUnreadMessagesForClient(client.id)).toBe(1)

    const thread = await listRequestMessages(req.id)
    expect(thread.map((m) => [m.fromStaff, m.authorName, m.readByOtherSide])).toEqual([
      [false, "Awa Client", true],
      [true, "Koffi Agent", false],
    ])
  })
})

describe("lecture des messages", () => {
  it("le client marque comme lus les messages du personnel, pas l'inverse", async () => {
    const { client, agent, req } = await setup()
    await sendAs(agent, req.publicId, "Pouvez-vous préciser l'adresse ?")
    await sendAs(agent, req.publicId, "Merci.")
    expect(await countUnreadMessagesForClient(client.id)).toBe(2)

    session.current = client
    expect(await markMessagesReadAction(req.publicId)).toEqual({ ok: true, data: { updated: 2 } })
    expect(await countUnreadMessagesForClient(client.id)).toBe(0)
    // Déjà lus : rien à faire.
    expect(await markMessagesReadAction(req.publicId)).toEqual({ ok: true, data: { updated: 0 } })
  })

  it("un client ne peut pas marquer comme lus les messages de la demande d'un autre", async () => {
    const { client, agent, req } = await setup()
    await sendAs(agent, req.publicId)
    const intruder = await createUser("client", "Intrus")
    session.current = intruder
    expect(await markMessagesReadAction(req.publicId)).toEqual({ ok: false, error: "Demande introuvable" })
    expect(await countUnreadMessagesForClient(client.id)).toBe(1)
  })

  it("le personnel marque comme lus les messages du client", async () => {
    const { client, agent, req } = await setup()
    await sendAs(client, req.publicId)
    session.current = agent
    expect(await markMessagesReadAction(req.publicId)).toEqual({ ok: true, data: { updated: 1 } })
    expect(await countUnreadMessagesForStaff(ADMIN_VIEWER)).toBe(0)
  })

  it("conversations : le client ne voit que les siennes, le personnel toutes", async () => {
    const a = await setup()
    const b = await setup()
    await sendAs(a.client, a.req.publicId)
    await sendAs(b.agent, b.req.publicId, "Bonjour")
    await sendAs(b.agent, b.req.publicId, "Bonjour encore")

    const mine = await listConversations({ clientId: b.client.id })
    expect(mine).toHaveLength(1)
    expect(mine[0]).toMatchObject({ id: b.req.publicId, messageCount: 2, unread: 2 })

    const staff = await listConversations({ staff: ADMIN_VIEWER })
    expect(staff.map((c) => c.id).sort()).toEqual([a.req.publicId, b.req.publicId].sort())
    expect(staff.find((c) => c.id === a.req.publicId)).toMatchObject({ unread: 1, clientName: "Awa Client" })
    expect(staff.find((c) => c.id === b.req.publicId)).toMatchObject({ unread: 0 })
  })
})

describe("e-mails regroupés", () => {
  it("message du personnel : le client est prévenu une fois par tranche de 30 minutes", async () => {
    const { client, agent, req } = await setup()
    await sendAs(agent, req.publicId, "Premier")
    await sendAs(agent, req.publicId, "Deuxième")
    expect(notifyNewRequestMessage).toHaveBeenCalledTimes(1)
    expect(notifyNewRequestMessage).toHaveBeenCalledWith(
      expect.objectContaining({ to: client.email, reference: req.reference, path: `/dashboard/demandes/${req.publicId}` })
    )

    // 31 minutes plus tard : un nouvel e-mail regroupe les non-lus.
    await db
      .update(requestMessageNotification)
      .set({ lastSentAt: new Date(Date.now() - 31 * 60 * 1000) })
      .where(eq(requestMessageNotification.recipientId, client.id))
    await sendAs(agent, req.publicId, "Troisième")
    expect(notifyNewRequestMessage).toHaveBeenCalledTimes(2)
    expect(notifyNewRequestMessage).toHaveBeenLastCalledWith(expect.objectContaining({ unreadCount: 3 }))
  })

  it("message du client : seul l'agent assigné est prévenu ; personne si non assignée", async () => {
    const { client, agent, req } = await setup()
    await sendAs(client, req.publicId)
    expect(notifyNewRequestMessage).not.toHaveBeenCalled()

    await db.update(request).set({ assignedTo: agent.id }).where(eq(request.id, req.id))
    await sendAs(client, req.publicId, "Relance")
    expect(notifyNewRequestMessage).toHaveBeenCalledWith(
      expect.objectContaining({ to: agent.email, path: `/admin/demandes/${req.publicId}`, unreadCount: 2 })
    )
  })

  it("réservation du créneau atomique en concurrence : un seul gagnant", async () => {
    const { client, req } = await setup()
    const results = await Promise.all(Array.from({ length: 8 }, () => claimMessageEmailSlot(req.id, client.id)))
    expect(results.filter(Boolean)).toHaveLength(1)
  })
})

describe("conservation", () => {
  it("les messages d'une demande clôturée depuis 5 ans sont supprimés, sauf legalHold", async () => {
    const old = await setup()
    const held = await setup()
    const recent = await setup()
    for (const s of [old, held, recent]) await sendAs(s.client, s.req.publicId)

    const sixYearsAgo = new Date()
    sixYearsAgo.setUTCFullYear(sixYearsAgo.getUTCFullYear() - 6)
    await db.update(request).set({ status: "completed", updatedAt: sixYearsAgo }).where(eq(request.id, old.req.id))
    await db
      .update(request)
      .set({ status: "completed", updatedAt: sixYearsAgo, legalHold: true })
      .where(eq(request.id, held.req.id))
    await db.update(request).set({ status: "completed" }).where(eq(request.id, recent.req.id))

    const res = await retentionCron(
      new Request("http://localhost/api/cron/data-retention", { headers: { authorization: "Bearer cron_test_secret" } })
    )
    expect(res.status).toBe(200)
    expect(await res.json()).toMatchObject({ messagesDeleted: 1 })

    const remaining = await db.select({ requestId: requestMessage.requestId }).from(requestMessage)
    expect(remaining.map((r) => r.requestId).sort()).toEqual([held.req.id, recent.req.id].sort())
  })
})
