import { NextResponse } from "next/server"
import { z } from "zod"
import { unsubscribeFromDraftReminders } from "@/lib/draft-reminders"
import { logger } from "@/lib/logger"

const tokenSchema = z.uuid()

function pageUrl(incoming: Request, params: Record<string, string>) {
  const url = new URL("/desinscription", incoming.url)
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value)
  return url
}

/**
 * Désinscription des relances de brouillon. POST uniquement : bouton de la page
 * `/desinscription` et désinscription en un clic des messageries (RFC 8058,
 * `List-Unsubscribe-Post`). Un GET (aperçu de lien, antivirus) ne désinscrit pas.
 */
export async function POST(incoming: Request) {
  const token = tokenSchema.safeParse(new URL(incoming.url).searchParams.get("token"))
  if (!token.success) return NextResponse.redirect(pageUrl(incoming, { erreur: "1" }), 303)
  const ok = await unsubscribeFromDraftReminders(token.data)
  if (ok) logger.info("Désinscription des relances de brouillon", { job: "unsubscribe" })
  return NextResponse.redirect(pageUrl(incoming, ok ? { fait: "1" } : { erreur: "1" }), 303)
}

export async function GET(incoming: Request) {
  const token = new URL(incoming.url).searchParams.get("token") ?? ""
  return NextResponse.redirect(pageUrl(incoming, tokenSchema.safeParse(token).success ? { token } : { erreur: "1" }), 303)
}
