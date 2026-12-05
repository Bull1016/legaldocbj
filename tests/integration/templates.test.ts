import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { auditLog, legalTemplate } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { createCategoryAction } from "@/app/actions/categories"
import { saveLegalTemplateAction, setTemplateAccessAction, setTemplatePublishedAction } from "@/app/actions/content"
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

async function createTemplate(values: { isFree?: boolean; price?: number; published?: boolean } = {}) {
  const [row] = await db
    .insert(legalTemplate)
    .values({ title: "Bail", category: "Contrats", content: "Texte", isFree: true, price: 0, published: true, ...values })
    .returning()
  return row
}

async function readTemplate(id: number) {
  const [row] = await db.select().from(legalTemplate).where(eq(legalTemplate.id, id))
  return row
}

describe("setTemplatePublishedAction", () => {
  it("est réservée aux admins", async () => {
    const tpl = await createTemplate()
    session.current = await createUser("agent")
    expect((await setTemplatePublishedAction(tpl.publicId, false)).ok).toBe(false)
    expect((await readTemplate(tpl.id)).published).toBe(true)
  })

  it("dépublie, republie et journalise", async () => {
    const tpl = await createTemplate()
    session.current = await createUser("admin")
    expect((await setTemplatePublishedAction(tpl.publicId, false)).ok).toBe(true)
    expect((await readTemplate(tpl.id)).published).toBe(false)
    expect((await setTemplatePublishedAction(tpl.publicId, true)).ok).toBe(true)
    expect((await readTemplate(tpl.id)).published).toBe(true)
    expect(await db.select().from(auditLog).where(eq(auditLog.entityType, "legal_template"))).toHaveLength(2)
    expect(await setTemplatePublishedAction(MISSING_ID, true)).toEqual({ ok: false, error: "Modèle introuvable" })
  })
})

describe("setTemplateAccessAction", () => {
  it("est réservée aux admins", async () => {
    const tpl = await createTemplate()
    session.current = await createUser("client")
    expect((await setTemplateAccessAction({ id: tpl.publicId, isFree: false, price: 5000 })).ok).toBe(false)
    expect((await readTemplate(tpl.id)).isFree).toBe(true)
  })

  it("exige un prix entier strictement positif pour passer en payant", async () => {
    const tpl = await createTemplate()
    session.current = await createUser("admin")
    // @ts-expect-error prix absent, comme un appel forgé
    expect((await setTemplateAccessAction({ id: tpl.publicId, isFree: false })).ok).toBe(false)
    expect((await setTemplateAccessAction({ id: tpl.publicId, isFree: false, price: 0 })).ok).toBe(false)
    expect((await setTemplateAccessAction({ id: tpl.publicId, isFree: false, price: 12.5 })).ok).toBe(false)
    expect((await readTemplate(tpl.id)).isFree).toBe(true)

    expect((await setTemplateAccessAction({ id: tpl.publicId, isFree: false, price: 15000 })).ok).toBe(true)
    expect(await readTemplate(tpl.id)).toMatchObject({ isFree: false, price: 15000 })
  })

  it("remet le prix à 0 en repassant en gratuit", async () => {
    const tpl = await createTemplate({ isFree: false, price: 8000 })
    session.current = await createUser("admin")
    expect((await setTemplateAccessAction({ id: tpl.publicId, isFree: true })).ok).toBe(true)
    expect(await readTemplate(tpl.id)).toMatchObject({ isFree: true, price: 0 })
  })
})

describe("saveLegalTemplateAction", () => {
  it("refuse un modèle payant sans prix", async () => {
    session.current = await createUser("admin")
    const cat = await createCategoryAction({ domain: "legal_template", name: "Contrats" })
    if (!cat.ok) throw new Error(cat.error)
    const base = { title: "Bail", categoryId: cat.data.id, fields: [], content: "Texte", published: true }
    expect(await saveLegalTemplateAction({ ...base, isFree: false, price: 0 })).toEqual({
      ok: false,
      error: "Le prix est obligatoire pour un modèle payant",
    })
    expect((await saveLegalTemplateAction({ ...base, isFree: false, price: 5000 })).ok).toBe(true)
  })
})
