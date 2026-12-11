import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { auditLog, documentType, request, requestEvent, resourceArticle, teamMember, testimonial } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import {
  adminDeleteTeamMember,
  adminDeleteTestimonial,
  adminSaveServiceContent,
  adminSaveTeamMember,
  adminSaveTestimonial,
} from "@/app/actions/catalog"
import { getPublishedTeam, getPublishedTestimonials, getTrustStats, getTrustStatsRaw } from "@/lib/trust"
import { buildSitemap } from "@/lib/sitemap"
import { createDocumentType, createRequest, createUser, resetDatabase, type TestUser } from "./helpers"

const MISSING_ID = "00000000-0000-4000-8000-000000000000"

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

const content = {
  tagline: "Votre nouveau gérant déclaré en 7 jours.",
  delayLabel: "7 jours ouvrés",
  includes: ["Procès-verbal", "", "Inscription au RCCM"],
  steps: [{ title: "Questionnaire", text: "En ligne." }],
  faq: [{ question: "Combien de temps ?", answer: "Sept jours ouvrés." }],
  seoTitle: "Changer de gérant au Bénin",
  seoDescription: "",
  sortOrder: 20,
}

const testimonialInput = {
  authorName: "Awa D.",
  authorDetail: "Gérante, Cotonou",
  content: "Dossier traité rapidement et bien expliqué.",
  consentAt: "2026-11-02",
  consentProof: "E-mail de l'autrice du 02/11/2026",
  published: true,
}

describe("adminSaveServiceContent", () => {
  it("est réservée aux admins", async () => {
    const type = await createDocumentType()
    for (const role of ["agent", "client"] as const) {
      session.current = await createUser(role)
      expect((await adminSaveServiceContent(type.publicId, content)).ok).toBe(false)
    }
    const [row] = await db.select().from(documentType).where(eq(documentType.id, type.id))
    expect(row.tagline).toBeNull()
  })

  it("enregistre le contenu nettoyé et journalise", async () => {
    const type = await createDocumentType()
    session.current = await createUser("admin")
    expect(await adminSaveServiceContent(type.publicId, content)).toEqual({ ok: true, data: undefined })

    const [row] = await db.select().from(documentType).where(eq(documentType.id, type.id))
    expect(row).toMatchObject({
      tagline: content.tagline,
      delayLabel: "7 jours ouvrés",
      includes: ["Procès-verbal", "Inscription au RCCM"],
      steps: content.steps,
      faq: content.faq,
      seoTitle: "Changer de gérant au Bénin",
      seoDescription: null,
      sortOrder: 20,
    })
    const logs = await db.select().from(auditLog).where(eq(auditLog.action, "DOCUMENT_TYPE_CONTENT_UPDATED"))
    expect(logs).toHaveLength(1)
  })

  it("refuse un contenu invalide ou une démarche inconnue", async () => {
    const type = await createDocumentType()
    session.current = await createUser("admin")
    expect((await adminSaveServiceContent(type.publicId, { ...content, seoTitle: "x".repeat(80) })).ok).toBe(false)
    expect(await adminSaveServiceContent(MISSING_ID, content)).toEqual({ ok: false, error: "Démarche introuvable" })
    expect((await adminSaveServiceContent("pas-un-uuid", content)).ok).toBe(false)
  })
})

describe("témoignages", () => {
  it("sont réservés aux admins", async () => {
    session.current = await createUser("agent")
    expect((await adminSaveTestimonial(testimonialInput)).ok).toBe(false)
    expect(await db.select().from(testimonial)).toHaveLength(0)
  })

  it("exigent la preuve du consentement", async () => {
    session.current = await createUser("admin")
    expect((await adminSaveTestimonial({ ...testimonialInput, consentProof: "" })).ok).toBe(false)
    expect((await adminSaveTestimonial({ ...testimonialInput, consentAt: "2999-01-01" })).ok).toBe(false)
  })

  it("n'affichent publiquement que les témoignages publiés, par démarche si demandé", async () => {
    const type = await createDocumentType()
    session.current = await createUser("admin")
    const published = await adminSaveTestimonial({ ...testimonialInput, documentTypeId: type.publicId })
    expect(published.ok).toBe(true)
    await adminSaveTestimonial({ ...testimonialInput, authorName: "Brouillon", published: false })

    const all = await getPublishedTestimonials()
    expect(all.map((t) => t.authorName)).toEqual(["Awa D."])
    expect(all[0].serviceName).toBe(type.name)
    expect(await getPublishedTestimonials({ documentTypeId: type.id })).toHaveLength(1)
    const other = await createDocumentType()
    expect(await getPublishedTestimonials({ documentTypeId: other.id })).toHaveLength(0)

    // Masqué puis supprimé (retrait du consentement).
    if (!published.ok) throw new Error("création refusée")
    expect((await adminSaveTestimonial({ ...testimonialInput, id: published.data.id, published: false })).ok).toBe(true)
    expect(await getPublishedTestimonials()).toHaveLength(0)
    expect((await adminDeleteTestimonial(published.data.id)).ok).toBe(true)
    expect(await db.select().from(testimonial)).toHaveLength(1)
    expect(await adminDeleteTestimonial(published.data.id)).toEqual({ ok: false, error: "Témoignage introuvable" })
  })

  it("refusent une démarche inconnue", async () => {
    session.current = await createUser("admin")
    expect(await adminSaveTestimonial({ ...testimonialInput, documentTypeId: MISSING_ID })).toEqual({
      ok: false,
      error: "Démarche introuvable",
    })
  })
})

describe("équipe", () => {
  it("est réservée aux admins et ne montre que les fiches affichées", async () => {
    session.current = await createUser("client")
    expect((await adminSaveTeamMember({ name: "Koffi", title: "Juriste", published: true })).ok).toBe(false)

    session.current = await createUser("admin")
    const koffi = await adminSaveTeamMember({ name: "Koffi A.", title: "Juriste, droit des affaires", published: true })
    await adminSaveTeamMember({ name: "Masqué", title: "Stagiaire", published: false })
    expect((await getPublishedTeam()).map((m) => m.name)).toEqual(["Koffi A."])

    if (!koffi.ok) throw new Error("création refusée")
    expect((await adminDeleteTeamMember(koffi.data.id)).ok).toBe(true)
    expect(await getPublishedTeam()).toHaveLength(0)
    expect(await db.select().from(teamMember)).toHaveLength(1)
  })
})

describe("indicateurs de confiance", () => {
  async function completedRequest(userId: string, documentTypeId: number, days: number) {
    const req = await createRequest(userId, documentTypeId, "completed")
    const start = new Date(Date.now() - (days + 1) * 86_400_000)
    const end = new Date(start.getTime() + days * 86_400_000)
    await db.insert(requestEvent).values([
      { requestId: req.id, actorId: userId, type: "submitted", createdAt: start },
      { requestId: req.id, actorId: "agent", type: "completed", createdAt: end },
    ])
    return req
  }

  it("calcule les dossiers terminés et le délai moyen depuis la soumission", async () => {
    const client = await createUser("client")
    const type = await createDocumentType()
    await completedRequest(client.id, type.id, 2)
    await completedRequest(client.id, type.id, 4)
    // Terminée sans événement de soumission : comptée, mais pas mesurée.
    await createRequest(client.id, type.id, "completed")
    // Non terminée : ignorée.
    await createRequest(client.id, type.id, "in_review")

    const raw = await getTrustStatsRaw()
    expect(raw.completedCount).toBe(3)
    expect(raw.measuredCount).toBe(2)
    expect(raw.averageDays).toBeCloseTo(3, 3)
    // Trop peu de dossiers pour être affichés.
    expect(await getTrustStats()).toEqual({ completedCount: null, averageDelayLabel: null })
  })

  it("affiche les indicateurs au-delà du seuil", async () => {
    const client = await createUser("client")
    const type = await createDocumentType()
    for (let i = 0; i < 10; i++) await completedRequest(client.id, type.id, 3)
    expect(await getTrustStats()).toEqual({ completedCount: 10, averageDelayLabel: "3 jours" })
    expect(await db.select().from(request)).toHaveLength(10)
  })
})

describe("buildSitemap", () => {
  it("liste les démarches actives et les articles publiés, rien d'autre", async () => {
    const active = await createDocumentType()
    const inactive = await createDocumentType()
    await db.update(documentType).set({ active: false }).where(eq(documentType.id, inactive.id))
    await db.insert(resourceArticle).values([
      { title: "Publié", slug: "publie", category: "Guides", content: "x" },
      { title: "Brouillon", slug: "brouillon", category: "Guides", content: "x", published: false },
      { title: "Archivé", slug: "archive", category: "Guides", content: "x", archivedAt: new Date() },
    ])

    const urls = (await buildSitemap()).map((entry) => entry.url)
    expect(urls).toContain("http://localhost:3000/")
    expect(urls).toContain("http://localhost:3000/services")
    expect(urls).toContain(`http://localhost:3000/services/${active.slug}`)
    expect(urls).not.toContain(`http://localhost:3000/services/${inactive.slug}`)
    expect(urls).toContain("http://localhost:3000/ressources/publie")
    expect(urls.some((u) => u.includes("brouillon") || u.includes("archive"))).toBe(false)
    expect(urls.some((u) => u.includes("/admin") || u.includes("/dashboard"))).toBe(false)
  })
})
