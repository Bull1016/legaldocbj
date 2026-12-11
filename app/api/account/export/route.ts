import { and, eq, gte } from "drizzle-orm"
import { NextResponse } from "next/server"
import { buildAccountExport } from "@/lib/account-data"
import { createAuditLog } from "@/lib/audit"
import { db } from "@/lib/db"
import { auditLog } from "@/lib/db/schema"
import { logger } from "@/lib/logger"
import { getSessionUser } from "@/lib/session"

/** Un export toutes les 10 minutes au plus par compte (archive potentiellement lourde). */
const EXPORT_COOLDOWN_MS = 10 * 60 * 1000

/**
 * Export des données du compte connecté (lot H, APDP) : archive ZIP (JSON + fichiers),
 * journalisée (`ACCOUNT_DATA_EXPORTED`). Le compte ne peut exporter que ses propres données.
 */
export async function GET(incomingRequest: Request) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const [recent] = await db
    .select({ id: auditLog.id })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.actorId, user.id),
        eq(auditLog.action, "ACCOUNT_DATA_EXPORTED"),
        gte(auditLog.createdAt, new Date(Date.now() - EXPORT_COOLDOWN_MS))
      )
    )
    .limit(1)
  if (recent) {
    return new NextResponse("Un export vient d'être généré. Réessayez dans quelques minutes.", {
      status: 429,
      headers: { "Content-Type": "text/plain; charset=utf-8", "Retry-After": "600" },
    })
  }

  let archive: Awaited<ReturnType<typeof buildAccountExport>>
  try {
    archive = await buildAccountExport(user.id)
  } catch (error) {
    logger.error("Export des données du compte impossible", { userId: user.id, error })
    return new NextResponse("Export momentanément indisponible", { status: 500 })
  }

  await createAuditLog({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: "ACCOUNT_DATA_EXPORTED",
    entityType: "user",
    entityId: user.id,
    details: { files: archive.fileCount, skipped: archive.skipped, bytes: archive.zip.byteLength },
    ipAddress: incomingRequest.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
  })

  const date = new Date().toISOString().slice(0, 10)
  return new NextResponse(Buffer.from(archive.zip), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="legaldoc-mes-donnees-${date}.zip"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
