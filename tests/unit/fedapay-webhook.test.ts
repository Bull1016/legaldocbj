import { createHmac } from "node:crypto"
import { afterEach, describe, expect, it, vi } from "vitest"
import { WebhookSignatureError, verifyFedaPayWebhook } from "@/lib/fedapay-webhook"

const secret = "wh_test_secret"
const body = JSON.stringify({ name: "transaction.approved", entity: { id: 42, amount: 5000 } })

function sign(payload: string, timestamp: number, key = secret) {
  return createHmac("sha256", key).update(`${timestamp}.${payload}`).digest("hex")
}

describe("verifyFedaPayWebhook", () => {
  afterEach(() => vi.useRealTimers())

  it("accepte une signature valide et renvoie la charge utile", () => {
    const t = Math.floor(Date.now() / 1000)
    expect(verifyFedaPayWebhook(body, `t=${t},s=${sign(body, t)}`, secret)).toEqual(JSON.parse(body))
  })

  it("accepte plusieurs signatures si l'une correspond (rotation du secret)", () => {
    const t = Math.floor(Date.now() / 1000)
    const header = `t=${t},s=${sign(body, t, "ancien")},s=${sign(body, t)}`
    expect(verifyFedaPayWebhook(body, header, secret)).toBeTruthy()
  })

  it("refuse un corps modifié", () => {
    const t = Math.floor(Date.now() / 1000)
    expect(() => verifyFedaPayWebhook(`${body} `, `t=${t},s=${sign(body, t)}`, secret)).toThrow(WebhookSignatureError)
  })

  it("refuse un mauvais secret", () => {
    const t = Math.floor(Date.now() / 1000)
    expect(() => verifyFedaPayWebhook(body, `t=${t},s=${sign(body, t, "autre")}`, secret)).toThrow("Signature invalide")
  })

  it("refuse un horodatage hors tolérance (rejeu)", () => {
    const t = Math.floor(Date.now() / 1000) - 3600
    expect(() => verifyFedaPayWebhook(body, `t=${t},s=${sign(body, t)}`, secret)).toThrow(/tolérance/)
  })

  it("refuse un en-tête sans horodatage ou sans signature", () => {
    const t = Math.floor(Date.now() / 1000)
    expect(() => verifyFedaPayWebhook(body, `s=${sign(body, t)}`, secret)).toThrow(/Horodatage/)
    expect(() => verifyFedaPayWebhook(body, `t=${t}`, secret)).toThrow(/Aucune signature/)
  })
})
