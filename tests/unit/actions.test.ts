import { describe, expect, it, vi } from "vitest"
import { z } from "zod"
import { ActionError, runAction } from "@/lib/actions"

describe("runAction", () => {
  it("enveloppe le résultat", async () => {
    await expect(runAction(async () => 42)).resolves.toEqual({ ok: true, data: 42 })
  })

  it("renvoie le message d'une ActionError", async () => {
    await expect(
      runAction(async () => {
        throw new ActionError("Demande introuvable")
      })
    ).resolves.toEqual({ ok: false, error: "Demande introuvable" })
  })

  it("renvoie le premier message Zod", async () => {
    const result = await runAction(async () => z.string().min(3, "Trop court").parse("a"))
    expect(result).toEqual({ ok: false, error: "Trop court" })
  })

  it("traduit une violation d'unicité, même enveloppée", async () => {
    const result = await runAction(async () => {
      throw new Error("Failed query", { cause: { code: "23505" } })
    })
    expect(result).toEqual({ ok: false, error: "Cette valeur est déjà utilisée." })
  })

  it("masque les erreurs inattendues", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const result = await runAction(async () => {
      throw new Error("password=secret in connection string")
    })
    expect(result.ok).toBe(false)
    expect(!result.ok && result.error).not.toMatch(/secret/)
    expect(spy).toHaveBeenCalled()
    spy.mockRestore()
  })
})
