import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { auditLog, contentCategory, documentType, legalTemplate, resourceArticle } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { adminCreateDocumentType, adminUpdateDocumentType } from "@/app/actions/admin"
import { createCategoryAction } from "@/app/actions/categories"
import { saveLegalTemplateAction, saveResourceArticleAction } from "@/app/actions/content"
import { createUser, resetDatabase, type TestUser } from "./helpers"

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

async function asAdmin() {
  session.current = await createUser("admin")
}

async function newCategory(domain: "document_type" | "legal_template" | "resource_article", name: string) {
  const result = await createCategoryAction({ domain, name })
  if (!result.ok) throw new Error(result.error)
  return result.data
}

describe("createCategoryAction", () => {
  it("est réservée aux admins", async () => {
    session.current = await createUser("client")
    expect((await createCategoryAction({ domain: "document_type", name: "Entreprise" })).ok).toBe(false)
    session.current = await createUser("agent")
    expect((await createCategoryAction({ domain: "document_type", name: "Entreprise" })).ok).toBe(false)
    expect(await db.select().from(contentCategory)).toHaveLength(0)
  })

  it("crée la catégorie, nettoie le nom et journalise", async () => {
    await asAdmin()
    const created = await newCategory("document_type", "  État   civil ")
    expect(created.name).toBe("État civil")
    const logs = await db.select().from(auditLog).where(eq(auditLog.action, "CATEGORY_CREATED"))
    expect(logs).toHaveLength(1)
  })

  it("renvoie la catégorie existante au lieu d'un doublon (casse ignorée)", async () => {
    await asAdmin()
    const first = await newCategory("legal_template", "Statuts")
    const second = await newCategory("legal_template", "statuts")
    expect(second.id).toBe(first.id)
    expect(await db.select().from(contentCategory)).toHaveLength(1)
  })

  it("garde des listes séparées par domaine", async () => {
    await asAdmin()
    const a = await newCategory("legal_template", "Fiscalité")
    const b = await newCategory("resource_article", "Fiscalité")
    expect(a.id).not.toBe(b.id)
  })

  it("refuse un domaine inconnu et un nom vide ou trop long", async () => {
    await asAdmin()
    // @ts-expect-error domaine hors liste, comme un appel forgé
    expect((await createCategoryAction({ domain: "user", name: "X" })).ok).toBe(false)
    expect((await createCategoryAction({ domain: "document_type", name: "   " })).ok).toBe(false)
    expect((await createCategoryAction({ domain: "document_type", name: "x".repeat(101) })).ok).toBe(false)
  })
})

describe("enregistrement avec catégorie", () => {
  const demarche = { name: "Casier", slug: "casier", description: "", price: 0, active: true }

  it("démarche : enregistre l'id et recopie le nom", async () => {
    await asAdmin()
    const cat = await newCategory("document_type", "Justice")
    const result = await adminCreateDocumentType({ ...demarche, categoryId: cat.id })
    expect(result.ok).toBe(true)
    const [row] = await db.select().from(documentType)
    expect(row).toMatchObject({ categoryId: cat.id, category: "Justice" })

    // La catégorie reste facultative pour une démarche.
    expect((await adminUpdateDocumentType(row.publicId, { ...demarche, categoryId: null })).ok).toBe(true)
    const [updated] = await db.select().from(documentType)
    expect(updated).toMatchObject({ categoryId: null, category: null })
  })

  it("refuse une catégorie d'un autre domaine ou inexistante", async () => {
    await asAdmin()
    const articleCat = await newCategory("resource_article", "Guides")
    const wrong = await adminCreateDocumentType({ ...demarche, categoryId: articleCat.id })
    expect(wrong).toEqual({ ok: false, error: "Catégorie introuvable" })
    expect((await adminCreateDocumentType({ ...demarche, categoryId: 9999 })).ok).toBe(false)
    expect(await db.select().from(documentType)).toHaveLength(0)
  })

  it("modèle et article : catégorie obligatoire et vérifiée", async () => {
    await asAdmin()
    const tplCat = await newCategory("legal_template", "Contrats")
    const artCat = await newCategory("resource_article", "Guides")
    const template = { title: "Bail", fields: [], content: "Texte", isFree: true, price: 0, published: true }
    const article = { title: "Guide", slug: "guide", content: "Texte", published: true }

    expect((await saveLegalTemplateAction({ ...template, categoryId: artCat.id })).ok).toBe(false)
    expect((await saveLegalTemplateAction({ ...template, categoryId: tplCat.id })).ok).toBe(true)
    expect((await saveResourceArticleAction({ ...article, categoryId: tplCat.id })).ok).toBe(false)
    expect((await saveResourceArticleAction({ ...article, categoryId: artCat.id })).ok).toBe(true)

    const [tpl] = await db.select().from(legalTemplate)
    const [art] = await db.select().from(resourceArticle)
    expect(tpl).toMatchObject({ categoryId: tplCat.id, category: "Contrats" })
    expect(art).toMatchObject({ categoryId: artCat.id, category: "Guides" })
  })
})
