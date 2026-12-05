import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { auditLog, resourceArticle } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { createCategoryAction } from "@/app/actions/categories"
import {
  archiveResourceArticleAction,
  saveResourceArticleAction,
  setArticlePublishedAction,
} from "@/app/actions/content"
import { createUser, resetDatabase, type TestUser } from "./helpers"

/** UUID valide qui ne correspond à aucune ligne. */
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

async function createArticle(values: { slug?: string; published?: boolean } = {}) {
  const [row] = await db
    .insert(resourceArticle)
    .values({ title: "Guide", slug: "guide", category: "Guides", content: "Texte", published: true, ...values })
    .returning()
  return row
}

async function readArticle(id: number) {
  const [row] = await db.select().from(resourceArticle).where(eq(resourceArticle.id, id))
  return row
}

describe("setArticlePublishedAction", () => {
  it("est réservée aux admins", async () => {
    const art = await createArticle()
    session.current = await createUser("agent")
    expect((await setArticlePublishedAction(art.publicId, false)).ok).toBe(false)
    expect((await readArticle(art.id)).published).toBe(true)
  })

  it("dépublie, republie et journalise", async () => {
    const art = await createArticle()
    session.current = await createUser("admin")
    expect((await setArticlePublishedAction(art.publicId, false)).ok).toBe(true)
    expect((await readArticle(art.id)).published).toBe(false)
    expect((await setArticlePublishedAction(art.publicId, true)).ok).toBe(true)
    expect((await readArticle(art.id)).published).toBe(true)
    expect(await db.select().from(auditLog).where(eq(auditLog.entityType, "resource_article"))).toHaveLength(2)
    expect(await setArticlePublishedAction(MISSING_ID, true)).toEqual({ ok: false, error: "Article introuvable" })
  })
})

describe("archiveResourceArticleAction", () => {
  it("est réservée aux admins", async () => {
    const art = await createArticle()
    session.current = await createUser("client")
    expect((await archiveResourceArticleAction(art.publicId)).ok).toBe(false)
    session.current = await createUser("agent")
    expect((await archiveResourceArticleAction(art.publicId)).ok).toBe(false)
    expect((await readArticle(art.id)).archivedAt).toBeNull()
  })

  it("archive sans supprimer, journalise, puis bloque toute modification", async () => {
    const art = await createArticle()
    session.current = await createUser("admin")
    expect((await archiveResourceArticleAction(art.publicId)).ok).toBe(true)

    const archived = await readArticle(art.id)
    expect(archived.archivedAt).toBeInstanceOf(Date)
    expect(archived.content).toBe("Texte")
    const logs = await db.select().from(auditLog).where(eq(auditLog.action, "RESOURCE_ARTICLE_ARCHIVED"))
    expect(logs).toHaveLength(1)

    // Un article archivé n'est plus modifiable (appel forgé avec son id).
    expect(await archiveResourceArticleAction(art.publicId)).toEqual({ ok: false, error: "Article introuvable" })
    expect(await setArticlePublishedAction(art.publicId, false)).toEqual({ ok: false, error: "Article introuvable" })
    const cat = await createCategoryAction({ domain: "resource_article", name: "Guides" })
    if (!cat.ok) throw new Error(cat.error)
    const save = await saveResourceArticleAction({
      id: art.publicId,
      title: "Modifié",
      slug: "guide",
      categoryId: cat.data.id,
      content: "Autre",
      published: true,
    })
    expect(save).toEqual({ ok: false, error: "Article introuvable" })
    expect((await readArticle(art.id)).title).toBe("Guide")
  })

  it("signale un slug pris par un article archivé", async () => {
    const art = await createArticle()
    session.current = await createUser("admin")
    await archiveResourceArticleAction(art.publicId)
    const cat = await createCategoryAction({ domain: "resource_article", name: "Guides" })
    if (!cat.ok) throw new Error(cat.error)
    const result = await saveResourceArticleAction({
      title: "Nouveau",
      slug: "guide",
      categoryId: cat.data.id,
      content: "Texte",
      published: true,
    })
    expect(result).toEqual({ ok: false, error: "Le slug « guide » est déjà utilisé par un article archivé" })
  })
})
