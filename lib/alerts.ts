import "server-only"

import { sendEmail } from "@/lib/email"
import { escapeHtml } from "@/lib/html"
import { logger } from "@/lib/logger"

// Alertes d'exploitation : toujours journalisées, et envoyées par e-mail à
// ALERT_EMAIL si défini. Une même alerte n'est envoyée qu'une fois par quart
// d'heure et par instance, pour éviter les rafales.
const recent = new Map<string, number>()
const COOLDOWN_MS = 15 * 60 * 1000

export async function alertOps(key: string, message: string, context: Record<string, unknown> = {}) {
  logger.error(`ALERTE ${key} : ${message}`, { alert: key, ...context })

  const to = process.env.ALERT_EMAIL
  if (!to) return
  const now = Date.now()
  const last = recent.get(key)
  if (last && now - last < COOLDOWN_MS) return
  recent.set(key, now)

  const details = escapeHtml(JSON.stringify(context, (_k, v) => (v instanceof Error ? v.message : v), 2))
  try {
    await sendEmail({
      to,
      subject: `[LegalDoc BJ] Alerte : ${key}`,
      html: `<p>${escapeHtml(message)}</p><pre style="font-size:12px">${details}</pre><p>Environnement : ${escapeHtml(process.env.VERCEL_ENV ?? process.env.NODE_ENV ?? "inconnu")}</p>`,
    })
  } catch (error) {
    logger.error("Envoi de l'alerte impossible", { alert: key, error })
  }
}
