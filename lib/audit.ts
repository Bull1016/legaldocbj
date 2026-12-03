import { headers } from "next/headers"
import { db } from "@/lib/db"
import { logger } from "@/lib/logger"
import { auditLog } from "@/lib/db/schema"

type DatabaseClient = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0]

/** Adresse IP du client (en-tête Vercel), ou null hors contexte de requête. */
export async function getRequestIp(): Promise<string | null> {
  try {
    const h = await headers()
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null
  } catch {
    return null
  }
}

export async function createAuditLog({
  actorId,
  actorName,
  actorRole,
  action,
  entityType,
  entityId,
  details,
  ipAddress,
}: {
  actorId: string
  actorName?: string | null
  actorRole: string
  action: string
  entityType: string
  entityId?: string | number | null
  details?: Record<string, unknown> | string | null
  ipAddress?: string | null
}, database: DatabaseClient = db) {
  try {
    const detailsStr = details === null ? null : typeof details === "object" ? JSON.stringify(details) : details
    await database.insert(auditLog).values({
      actorId,
      actorName: actorName || "Utilisateur",
      actorRole,
      action,
      entityType,
      entityId: entityId != null ? String(entityId) : null,
      details: detailsStr ?? null,
      ipAddress: ipAddress || (await getRequestIp()),
    })
  } catch (error) {
    // Le journal d'audit ne doit jamais faire échouer l'action, mais sa perte doit se voir.
    logger.error("Écriture du journal d'audit impossible", { action, entityType, entityId, error })
  }
}
