import { afterEach, describe, expect, it, vi } from "vitest"

import { describeResendError, sendEmail } from "@/lib/email"
import { logger } from "@/lib/logger"

describe("describeResendError", () => {
  it("extrait le nom et le message de l'erreur Resend", () => {
    const body = JSON.stringify({
      statusCode: 403,
      name: "validation_error",
      message: "The legaldoc.bj domain is not verified.",
    })
    expect(describeResendError(body)).toBe("validation_error : The legaldoc.bj domain is not verified.")
  })

  it("garde le texte brut d'une réponse non JSON, tronqué", () => {
    expect(describeResendError("Forbidden")).toBe("Forbidden")
    expect(describeResendError("x".repeat(500))).toHaveLength(300)
  })
})

describe("sendEmail", () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it("journalise le motif du refus de Resend et renvoie un échec", async () => {
    vi.stubEnv("RESEND_API_KEY", "re_test")
    const body = JSON.stringify({ name: "validation_error", message: "You can only send testing emails to your own email address." })
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body, { status: 403 })))
    const error = vi.spyOn(logger, "error").mockImplementation(() => {})

    const result = await sendEmail({ to: "client@example.com", subject: "Confirmez", html: "<p>x</p>" })

    expect(result.success).toBe(false)
    expect(error).toHaveBeenCalledWith("Resend a refusé l'e-mail", {
      status: 403,
      subject: "Confirmez",
      reason: "validation_error : You can only send testing emails to your own email address.",
    })
  })
})
