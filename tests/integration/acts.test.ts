import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import {
  auditLog,
  documentFieldGroup,
  documentStep,
  documentTypeTemplate,
  legalTemplate,
  request,
  requestAct,
  requestDeliverable,
  requestEvent,
  requestValue,
} from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import {
  adminSaveActTemplates,
  discardRequestActAction,
  generateRequestActsAction,
  publishRequestActAction,
  updateRequestActAction,
} from "@/app/actions/acts"
import { GET as downloadActDraft } from "@/app/api/acts/[id]/route"
import { GET as retentionCron } from "@/app/api/cron/data-retention/route"
import { notifyDeliverableAvailable } from "@/lib/notifications"
import { addField, createDocumentType, createRequest, createUser, resetDatabase, type TestUser } from "./helpers"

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

// Vercel Blob simulé : `put` garde le fichier envoyé, `del` note les suppressions.
const blobStore = vi.hoisted(() => ({
  puts: [] as { pathname: string; bytes: Uint8Array; contentType: string }[],
  deleted: [] as string[],
}))
vi.mock("@vercel/blob", () => ({
  put: vi.fn(async (pathname: string, body: Buffer, options: { contentType: string }) => {
    blobStore.puts.push({ pathname, bytes: new Uint8Array(body), contentType: options.contentType })
    return { url: `https://store.private.blob.vercel-storage.com/${pathname}`, pathname }
  }),
  del: vi.fn(async (url: string) => {
    blobStore.deleted.push(url)
  }),
  get: vi.fn(async () => null),
}))

beforeEach(async () => {
  await resetDatabase()
  session.current = null
  blobStore.puts = []
  blobStore.deleted = []
  vi.clearAllMocks()
})

const STATUTS = `STATUTS DE {{denomination|majuscules}}
Capital : {{capital|lettres}} ({{capital}})
{{#forme=SUARL}}Associé unique{{/forme}}{{^forme=SUARL}}Associés{{/forme}} :
{{#associes}}
{{@numero}}. {{nom}}
{{/associes}}
Gérant : {{gerant}}
Réf. {{@reference}}`

/** Démarche avec questionnaire (société + associés), un modèle rattaché et une demande remplie. */
async function setup(status = "in_review") {
  const admin = await createUser("admin")
  const agent = await createUser("agent")
  const client = await createUser("client", "Awa Client")
  const type = await createDocumentType(0)
  const [step] = await db.insert(documentStep).values({ documentTypeId: type.id, title: "Société", sortOrder: 10 }).returning()
  const [group] = await db
    .insert(documentFieldGroup)
    .values({ documentTypeId: type.id, stepId: step.id, key: "associes", label: "Associés", itemLabel: "Associé", minItems: 1, maxItems: 5 })
    .returning()
  const company = await addField(type.id, { stepId: step.id, fieldKey: "company_name", label: "Dénomination", sortOrder: 1 })
  const forme = await addField(type.id, { stepId: step.id, fieldKey: "forme", label: "Forme", fieldType: "select", options: ["SARL", "SUARL"], sortOrder: 2 })
  const capital = await addField(type.id, { stepId: step.id, fieldKey: "capital", label: "Capital", fieldType: "amount", sortOrder: 3 })
  const name = await addField(type.id, { stepId: step.id, groupId: group.id, fieldKey: "associate_name", label: "Nom", sortOrder: 1 })

  const [template] = await db
    .insert(legalTemplate)
    .values({ title: "Statuts SARL", category: "Statuts", content: STATUTS, published: false })
    .returning()

  const req = await createRequest(client.id, type.id, status)
  await db.insert(requestValue).values([
    { requestId: req.id, fieldId: company.id, fieldKey: "company_name", value: "Ébène" },
    { requestId: req.id, fieldId: forme.id, fieldKey: "forme", value: "SARL" },
    { requestId: req.id, fieldId: capital.id, fieldKey: "capital", value: "1000000" },
    { requestId: req.id, fieldId: name.id, fieldKey: "associate_name", itemIndex: 0, value: "Awa" },
    { requestId: req.id, fieldId: name.id, fieldKey: "associate_name", itemIndex: 1, value: "Koffi" },
  ])
  return { admin, agent, client, type, template, req }
}

async function link(ctx: Awaited<ReturnType<typeof setup>>, overrides: Partial<Parameters<typeof adminSaveActTemplates>[0]["links"][number]> = {}) {
  session.current = ctx.admin
  return adminSaveActTemplates({
    documentTypeId: ctx.type.publicId,
    links: [
      {
        templateId: ctx.template.publicId,
        label: "Statuts",
        format: "docx",
        active: true,
        mapping: [
          { marker: "denomination", source: "company_name" },
          { marker: "associes.nom", source: "associate_name" },
        ],
        ...overrides,
      },
    ],
  })
}

async function generate(user: TestUser, requestPublicId: string, extra: { templateLinkId?: string; overwrite?: boolean } = {}) {
  session.current = user
  return generateRequestActsAction({ requestId: requestPublicId, ...extra })
}

async function actsOf(requestId: number) {
  return db.select().from(requestAct).where(eq(requestAct.requestId, requestId))
}

describe("modèles d'actes d'une démarche", () => {
  it("l'admin rattache un modèle avec sa correspondance (audit écrit)", async () => {
    const ctx = await setup()
    expect(await link(ctx)).toEqual({ ok: true, data: undefined })
    const [row] = await db.select().from(documentTypeTemplate)
    expect(row).toMatchObject({ label: "Statuts", format: "docx", mapping: { denomination: "company_name", "associes.nom": "associate_name" } })
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "DOCUMENT_ACT_TEMPLATES_UPDATED"))).toHaveLength(1)

    // Réenregistrement : mise à jour, pas de doublon ; liste vide : retrait.
    expect((await link(ctx, { label: "Statuts constitutifs" })).ok).toBe(true)
    expect(await db.select().from(documentTypeTemplate)).toMatchObject([{ label: "Statuts constitutifs" }])
    expect((await adminSaveActTemplates({ documentTypeId: ctx.type.publicId, links: [] })).ok).toBe(true)
    expect(await db.select().from(documentTypeTemplate)).toHaveLength(0)
  })

  it("refuse un agent, un champ inconnu et un modèle invalide", async () => {
    const ctx = await setup()
    session.current = ctx.agent
    const asAgent = await adminSaveActTemplates({ documentTypeId: ctx.type.publicId, links: [] })
    expect(asAgent.ok).toBe(false)

    const unknown = await link(ctx, { mapping: [{ marker: "denomination", source: "inexistant" }] })
    expect(unknown).toMatchObject({ ok: false, error: expect.stringContaining("inexistant") })

    await db.update(legalTemplate).set({ content: "{{#associes}} sans fin" }).where(eq(legalTemplate.id, ctx.template.id))
    expect(await link(ctx)).toMatchObject({ ok: false, error: expect.stringContaining("n'est pas fermée") })
    expect(await db.select().from(documentTypeTemplate)).toHaveLength(0)
  })
})

describe("génération des actes d'une demande", () => {
  it("l'agent génère un brouillon rempli depuis les réponses, invisible du client", async () => {
    const ctx = await setup()
    await link(ctx)
    const result = await generate(ctx.agent, ctx.req.publicId)
    expect(result).toEqual({ ok: true, data: { created: 1, updated: 0, skipped: 0 } })

    const [act] = await actsOf(ctx.req.id)
    expect(act.status).toBe("draft")
    expect(act.content).toBe(
      `STATUTS DE ÉBÈNE\nCapital : un million (1 000 000 FCFA)\nAssociés :\n1. Awa\n2. Koffi\nGérant : [gerant]\nRéf. ${ctx.req.reference}`
    )
    expect(act.missing).toEqual([{ marker: "gerant", label: "gerant", placeholder: "[gerant]" }])
    // Aucun événement visible du client, aucun document livré.
    expect(await db.select().from(requestEvent).where(eq(requestEvent.requestId, ctx.req.id))).toHaveLength(0)
    expect(await db.select().from(requestDeliverable)).toHaveLength(0)
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "ACTS_GENERATED"))).toHaveLength(1)
  })

  it("garde le brouillon existant, sauf régénération demandée", async () => {
    const ctx = await setup()
    await link(ctx)
    await generate(ctx.agent, ctx.req.publicId)
    const [act] = await actsOf(ctx.req.id)
    session.current = ctx.agent
    await updateRequestActAction({ id: act.publicId, label: "Statuts", format: "docx", content: "Texte retravaillé" })

    expect(await generate(ctx.agent, ctx.req.publicId)).toEqual({ ok: true, data: { created: 0, updated: 0, skipped: 1 } })
    expect((await actsOf(ctx.req.id))[0].content).toBe("Texte retravaillé")

    const [linkRow] = await db.select().from(documentTypeTemplate)
    const regenerated = await generate(ctx.agent, ctx.req.publicId, { templateLinkId: linkRow.publicId, overwrite: true })
    expect(regenerated).toEqual({ ok: true, data: { created: 0, updated: 1, skipped: 0 } })
    const rows = await actsOf(ctx.req.id)
    expect(rows).toHaveLength(1)
    expect(rows[0].content).toContain("STATUTS DE ÉBÈNE")
  })

  it("refuse un client, une demande en brouillon ou rejetée, une démarche sans modèle", async () => {
    const ctx = await setup()
    await link(ctx)
    expect((await generate(ctx.client, ctx.req.publicId)).ok).toBe(false)

    for (const status of ["draft", "rejected"]) {
      await db.update(request).set({ status }).where(eq(request.id, ctx.req.id))
      expect(await generate(ctx.agent, ctx.req.publicId)).toMatchObject({ ok: false, error: expect.stringContaining("soumise") })
    }
    await db.update(request).set({ status: "in_review" }).where(eq(request.id, ctx.req.id))
    session.current = ctx.admin
    await adminSaveActTemplates({ documentTypeId: ctx.type.publicId, links: [] })
    expect(await generate(ctx.agent, ctx.req.publicId)).toMatchObject({ ok: false, error: expect.stringContaining("Aucun modèle") })
    expect(await actsOf(ctx.req.id)).toHaveLength(0)
  })
})

describe("relecture et publication", () => {
  async function draftOf(status = "in_review") {
    const ctx = await setup(status)
    await link(ctx)
    await generate(ctx.agent, ctx.req.publicId)
    const [act] = await actsOf(ctx.req.id)
    return { ...ctx, act }
  }

  it("enregistre les modifications et recalcule les valeurs à compléter", async () => {
    const { agent, act } = await draftOf()
    session.current = agent
    const result = await updateRequestActAction({
      id: act.publicId,
      label: "Statuts signés",
      format: "pdf",
      content: act.content.replace("[gerant]", "Koffi"),
    })
    expect(result).toEqual({ ok: true, data: { missing: 0 } })
    const [row] = await db.select().from(requestAct).where(eq(requestAct.id, act.id))
    expect(row).toMatchObject({ label: "Statuts signés", format: "pdf", missing: [], updatedBy: agent.id })
  })

  it("refuse de publier avec des valeurs à compléter, sauf confirmation", async () => {
    const { agent, act } = await draftOf()
    session.current = agent
    const refused = await publishRequestActAction({ id: act.publicId })
    expect(refused).toMatchObject({ ok: false, error: expect.stringContaining("[gerant]") })
    expect(blobStore.puts).toHaveLength(0)

    expect((await publishRequestActAction({ id: act.publicId, allowIncomplete: true })).ok).toBe(true)
  })

  it("publie l'acte comme document final : fichier, livrable, événement et audit", async () => {
    const { agent, act, req } = await draftOf()
    session.current = agent
    await updateRequestActAction({ id: act.publicId, label: "Statuts", format: "docx", content: act.content.replace("[gerant]", "Koffi") })
    const result = await publishRequestActAction({ id: act.publicId })
    expect(result.ok).toBe(true)

    expect(blobStore.puts).toHaveLength(1)
    const [put] = blobStore.puts
    expect(put.pathname).toMatch(new RegExp(`^deliverables/${req.publicId}/[0-9a-f-]{36}-Statuts\\.docx$`))
    expect(new TextDecoder().decode(put.bytes.slice(0, 2))).toBe("PK")

    const [deliverable] = await db.select().from(requestDeliverable).where(eq(requestDeliverable.requestId, req.id))
    expect(deliverable).toMatchObject({ label: "Statuts", fileName: "Statuts.docx", uploadedBy: agent.id, size: put.bytes.length })
    const [row] = await db.select().from(requestAct).where(eq(requestAct.id, act.id))
    expect(row).toMatchObject({ status: "published", deliverableId: deliverable.id, publishedBy: agent.id })
    const events = await db.select().from(requestEvent).where(eq(requestEvent.requestId, req.id))
    expect(events.map((e) => e.type)).toEqual(["deliverable_added"])
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "ACT_PUBLISHED"))).toHaveLength(1)
    // Demande pas terminée : l'e-mail partira à la clôture.
    expect(notifyDeliverableAvailable).not.toHaveBeenCalled()

    // Un acte publié n'est plus modifiable ni publiable une seconde fois.
    expect((await publishRequestActAction({ id: act.publicId })).ok).toBe(false)
    expect((await updateRequestActAction({ id: act.publicId, label: "X1", format: "docx", content: "x" })).ok).toBe(false)
    expect((await discardRequestActAction(act.publicId)).ok).toBe(false)
  })

  it("prévient le client quand l'acte est publié sur une demande terminée", async () => {
    const { agent, act, req } = await draftOf("completed")
    session.current = agent
    expect((await publishRequestActAction({ id: act.publicId, allowIncomplete: true })).ok).toBe(true)
    expect(notifyDeliverableAvailable).toHaveBeenCalledWith(expect.objectContaining({ requestPublicId: req.publicId, labels: ["Statuts"] }))
  })

  it("refuse la publication tant que les pièces sont attendues, et par un client", async () => {
    const { agent, client, act } = await draftOf("awaiting_documents")
    session.current = client
    expect((await publishRequestActAction({ id: act.publicId, allowIncomplete: true })).ok).toBe(false)
    session.current = agent
    expect(await publishRequestActAction({ id: act.publicId, allowIncomplete: true })).toMatchObject({
      ok: false,
      error: expect.stringContaining("Publication impossible"),
    })
    expect(blobStore.puts).toHaveLength(0)
  })

  it("supprime un brouillon (agent seulement)", async () => {
    const { agent, client, act, req } = await draftOf()
    session.current = client
    expect((await discardRequestActAction(act.publicId)).ok).toBe(false)
    session.current = agent
    expect((await discardRequestActAction(act.publicId)).ok).toBe(true)
    expect(await actsOf(req.id)).toHaveLength(0)
  })
})

describe("téléchargement d'un brouillon", () => {
  function download(id: string, format = "docx") {
    return downloadActDraft(new Request(`http://localhost/api/acts/${id}?format=${format}`), { params: Promise.resolve({ id }) })
  }

  it("réservé au personnel : le client (même propriétaire) reçoit 404", async () => {
    const ctx = await setup()
    await link(ctx)
    await generate(ctx.agent, ctx.req.publicId)
    const [act] = await actsOf(ctx.req.id)

    session.current = ctx.client
    expect((await download(act.publicId)).status).toBe(404)
    session.current = null
    expect((await download(act.publicId)).status).toBe(401)

    session.current = ctx.agent
    const res = await download(act.publicId, "pdf")
    expect(res.status).toBe(200)
    expect(res.headers.get("content-type")).toBe("application/pdf")
    expect(new TextDecoder().decode(new Uint8Array(await res.arrayBuffer()).slice(0, 5))).toBe("%PDF-")
    expect(await db.select().from(auditLog).where(eq(auditLog.action, "ACT_DRAFT_ACCESSED"))).toHaveLength(1)
  })
})

describe("conservation des données", () => {
  it("purge les actes des demandes clôturées depuis 5 ans, sauf legalHold", async () => {
    const ctx = await setup()
    await link(ctx)
    await generate(ctx.agent, ctx.req.publicId)
    const old = new Date()
    old.setUTCFullYear(old.getUTCFullYear() - 6)
    await db.update(request).set({ status: "completed", updatedAt: old }).where(eq(request.id, ctx.req.id))

    const res = await retentionCron(
      new Request("http://localhost/api/cron/data-retention", { headers: { authorization: "Bearer cron_test_secret" } })
    )
    expect(res.status).toBe(200)
    expect((await res.json()).actsDeleted).toBe(1)
    expect(await actsOf(ctx.req.id)).toHaveLength(0)
  })
})
