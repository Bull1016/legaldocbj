import "server-only"

import { createHmac, timingSafeEqual } from "node:crypto"

const DEFAULT_TOLERANCE_SECONDS = 300
const EXPECTED_SCHEME = "s"

export class WebhookSignatureError extends Error {}

/**
 * Verifies a FedaPay webhook signature and returns the parsed payload.
 *
 * Header format (same as the official SDK): `t=<unix seconds>,s=<hex hmac>`
 * where the HMAC-SHA256 is computed over `${t}.${rawBody}` with the webhook secret.
 * Replaces `Webhook.constructEvent` from the `fedapay` SDK, which pulled a vulnerable axios.
 */
export function verifyFedaPayWebhook(
  rawBody: string,
  header: string,
  secret: string,
  toleranceSeconds = DEFAULT_TOLERANCE_SECONDS,
): unknown {
  let timestamp = -1
  const signatures: string[] = []
  for (const item of header.split(",")) {
    const separator = item.indexOf("=")
    if (separator === -1) continue
    const key = item.slice(0, separator).trim()
    const value = item.slice(separator + 1).trim()
    if (key === "t") timestamp = Number.parseInt(value, 10)
    else if (key === EXPECTED_SCHEME) signatures.push(value)
  }

  if (!Number.isFinite(timestamp) || timestamp < 0) {
    throw new WebhookSignatureError("Horodatage absent de la signature")
  }
  if (signatures.length === 0) {
    throw new WebhookSignatureError("Aucune signature au format attendu")
  }

  const expected = Buffer.from(
    createHmac("sha256", secret).update(`${timestamp}.${rawBody}`, "utf8").digest("hex"),
    "utf8",
  )
  const matches = signatures.some((signature) => {
    const candidate = Buffer.from(signature, "utf8")
    return candidate.length === expected.length && timingSafeEqual(candidate, expected)
  })
  if (!matches) {
    throw new WebhookSignatureError("Signature invalide")
  }

  const age = Math.floor(Date.now() / 1000) - timestamp
  if (toleranceSeconds > 0 && Math.abs(age) > toleranceSeconds) {
    throw new WebhookSignatureError("Horodatage hors de la fenêtre de tolérance")
  }

  return JSON.parse(rawBody)
}
