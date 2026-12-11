import { logger } from "@/lib/logger"

export interface EmailOptions {
  to: string
  subject: string
  html: string
  /** En-têtes supplémentaires (ex. List-Unsubscribe). */
  headers?: Record<string, string>
}

// Extrait « name : message » de la réponse d'erreur JSON de Resend (tronqué).
export function describeResendError(body: string): string {
  let reason = body
  try {
    const parsed = JSON.parse(body) as { name?: unknown; message?: unknown }
    if (typeof parsed.message === "string") {
      reason = typeof parsed.name === "string" ? `${parsed.name} : ${parsed.message}` : parsed.message
    }
  } catch {
    // Corps non JSON : on garde le texte brut.
  }
  return reason.slice(0, 300)
}

export async function sendEmail({ to, subject, html, headers }: EmailOptions) {
  const resendApiKey = process.env.RESEND_API_KEY

  if (resendApiKey) {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 10000)

    try {
      const response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "LegalDoc BJ <noreply@legaldoc.bj>",
          to: [to],
          subject,
          html,
          ...(headers ? { headers } : {}),
        }),
        signal: controller.signal,
      })
      clearTimeout(timeoutId)

      if (!response.ok) {
        const errText = await response.text()
        // Motif renvoyé par Resend (domaine non vérifié, mode test limité au
        // propriétaire du compte, clé invalide…) : indispensable pour diagnostiquer.
        logger.error("Resend a refusé l'e-mail", {
          status: response.status,
          subject,
          reason: describeResendError(errText),
        })
        return { success: false, error: errText }
      } else {
        if (process.env.NODE_ENV === "development") {
          console.log(`[EMAIL SENT via Resend] To: ${to} | Subject: ${subject}`)
        } else {
          console.log(`[EMAIL SENT via Resend] Subject: ${subject}`)
        }
        return { success: true }
      }
    } catch (error) {
      clearTimeout(timeoutId)
      logger.error("Envoi via Resend impossible", { subject, error })
      return { success: false, error: String(error) }
    }
  }

  // Fallback mode: used ONLY when RESEND_API_KEY is absent
  if (process.env.NODE_ENV === "development") {
    console.log("==========================================")
    console.log(`[NOTIFICATION E-MAIL (Simulé / Log)]`)
    console.log(`À: ${to}`)
    console.log(`Sujet: ${subject}`)
    console.log(`Contenu: ${html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").slice(0, 300)}...`)
    // Liens complets (vérification d'e-mail, réinitialisation) pour pouvoir tester en local.
    for (const [, href] of html.matchAll(/href="([^"]+)"/g)) {
      console.log(`Lien: ${href.replace(/&amp;/g, "&")}`)
    }
    console.log("==========================================")
  } else {
    console.log(`[NOTIFICATION E-MAIL (Simulé)] Subject: ${subject}`)
  }

  return { success: true, simulated: true }
}
