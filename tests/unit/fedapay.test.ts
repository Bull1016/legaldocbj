import { afterEach, describe, expect, it, vi } from "vitest"
import { extractFedaPayTransaction, getFedaPayConfig, isSimulatedPaymentAllowed } from "@/lib/fedapay"

describe("extractFedaPayTransaction", () => {
  it("lit la clé versionnée renvoyée par l'API", () => {
    expect(extractFedaPayTransaction({ "v1/transaction": { id: 7, status: "approved" } })).toEqual({
      id: 7,
      status: "approved",
    })
  })

  it("accepte aussi les formes sans préfixe", () => {
    expect(extractFedaPayTransaction({ transaction: { id: 1 } })?.id).toBe(1)
    expect(extractFedaPayTransaction({ v1: { transaction: { id: 2 } } })?.id).toBe(2)
  })

  it("renvoie undefined pour une réponse inattendue", () => {
    expect(extractFedaPayTransaction(null)).toBeUndefined()
    expect(extractFedaPayTransaction({ data: [] })).toBeUndefined()
  })
})

describe("getFedaPayConfig / isSimulatedPaymentAllowed", () => {
  afterEach(() => vi.unstubAllEnvs())

  it("exige un environnement valide", () => {
    vi.stubEnv("FEDAPAY_ENVIRONMENT", "prod")
    expect(() => getFedaPayConfig()).toThrow()
  })

  it("exige une clé en live", () => {
    vi.stubEnv("FEDAPAY_ENVIRONMENT", "live")
    vi.stubEnv("FEDAPAY_SECRET_KEY", "")
    expect(() => getFedaPayConfig()).toThrow(/FEDAPAY_SECRET_KEY/)
  })

  it("n'autorise la simulation qu'en sandbox, sans clé et hors production", () => {
    vi.stubEnv("FEDAPAY_ENVIRONMENT", "sandbox")
    vi.stubEnv("FEDAPAY_SECRET_KEY", "")
    vi.stubEnv("NODE_ENV", "development")
    expect(isSimulatedPaymentAllowed()).toBe(true)

    vi.stubEnv("NODE_ENV", "production")
    expect(isSimulatedPaymentAllowed()).toBe(false)

    vi.stubEnv("NODE_ENV", "development")
    vi.stubEnv("FEDAPAY_SECRET_KEY", "sk_sandbox_x")
    expect(isSimulatedPaymentAllowed()).toBe(false)
  })
})
