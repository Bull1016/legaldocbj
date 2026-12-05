import { eq } from "drizzle-orm"
import { beforeEach, describe, expect, it, vi } from "vitest"
import { db } from "@/lib/db"
import { auditLog, documentType } from "@/lib/db/schema"
// vi.mock est remonté avant ces imports par Vitest.
import { adminSetDocumentTypeActive } from "@/app/actions/admin"
import { createDocumentType, createUser, resetDatabase, type TestUser } from "./helpers"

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

describe("adminSetDocumentTypeActive", () => {
  it("est réservée aux admins", async () => {
    const type = await createDocumentType(0)
    session.current = await createUser("agent")
    expect((await adminSetDocumentTypeActive(type.publicId, false)).ok).toBe(false)
    session.current = await createUser("client")
    expect((await adminSetDocumentTypeActive(type.publicId, false)).ok).toBe(false)
    const [row] = await db.select().from(documentType).where(eq(documentType.id, type.id))
    expect(row.active).toBe(true)
  })

  it("désactive puis réactive, et journalise chaque changement", async () => {
    const type = await createDocumentType(0)
    session.current = await createUser("admin")
    expect(await adminSetDocumentTypeActive(type.publicId, false)).toEqual({ ok: true, data: undefined })
    expect((await db.select().from(documentType).where(eq(documentType.id, type.id)))[0].active).toBe(false)
    // Déjà inactive : rien à écrire, rien à journaliser.
    expect((await adminSetDocumentTypeActive(type.publicId, false)).ok).toBe(true)
    expect((await adminSetDocumentTypeActive(type.publicId, true)).ok).toBe(true)
    expect((await db.select().from(documentType).where(eq(documentType.id, type.id)))[0].active).toBe(true)
    const logs = await db.select().from(auditLog).where(eq(auditLog.entityType, "document_type"))
    expect(logs).toHaveLength(2)
  })

  it("refuse une démarche inexistante et des entrées forgées", async () => {
    session.current = await createUser("admin")
    expect(await adminSetDocumentTypeActive(MISSING_ID, false)).toEqual({ ok: false, error: "Démarche introuvable" })
    // @ts-expect-error valeur non booléenne, comme un appel forgé
    expect((await adminSetDocumentTypeActive(MISSING_ID, "false")).ok).toBe(false)
    expect((await adminSetDocumentTypeActive("pas-un-uuid", true)).ok).toBe(false)
  })
})
