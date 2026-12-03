import { afterEach, describe, expect, it, vi } from "vitest"
import { logger } from "@/lib/logger"

describe("logger", () => {
  afterEach(() => vi.restoreAllMocks())

  it("écrit une ligne JSON et masque les secrets, même imbriqués", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logger.error("échec", {
      reference: "PAY-1",
      headers: { authorization: "Bearer abc", "x-fedapay-signature": "t=1,s=2" },
      password: "hunter2",
      apiKey: "sk_live",
      error: new Error("boom"),
    })
    const entry = JSON.parse(spy.mock.calls[0][0] as string)
    expect(entry).toMatchObject({ level: "error", msg: "échec", reference: "PAY-1", password: "[masqué]", apiKey: "[masqué]" })
    expect(entry.headers).toEqual({ authorization: "[masqué]", "x-fedapay-signature": "[masqué]" })
    expect(entry.error.message).toBe("boom")
    expect(JSON.stringify(entry)).not.toMatch(/hunter2|sk_live|Bearer abc/)
  })
})
