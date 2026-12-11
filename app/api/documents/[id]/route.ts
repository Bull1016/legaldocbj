import { get } from "@vercel/blob"
import { and, eq, isNull } from "drizzle-orm"
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { auditLog, request, requestDeliverable, requestValue } from "@/lib/db/schema"
import { isStaff } from "@/lib/roles"
import { canStaffAccessRequest } from "@/lib/request-access"
import { getSessionUser } from "@/lib/session"
import { isDeliverableUploadType } from "@/lib/uploads"
import { parsePublicId } from "@/lib/public-id"

type DownloadTarget = {
  kind: "request_value" | "request_deliverable"
  rowId: number
  requestId: number
  fileUrl: string | null
  fileName: string | null
}

/**
 * Pièce du client (request_value) ou document final (request_deliverable), désigné
 * par son UUID public. Accès : propriétaire de la demande ou personnel. Un document
 * final retiré (archivé) n'est plus servi au client, seulement au personnel.
 */
async function findDownloadTarget(
  publicId: string,
  user: { id: string; role: string }
): Promise<DownloadTarget | null> {
  const staff = isStaff(user.role)

  const [value] = await db
    .select({
      rowId: requestValue.id,
      requestId: request.id,
      ownerId: request.userId,
      assignedTo: request.assignedTo,
      fileUrl: requestValue.fileUrl,
      fileName: requestValue.fileName,
    })
    .from(requestValue)
    .innerJoin(request, eq(request.id, requestValue.requestId))
    .where(eq(requestValue.publicId, publicId))
    .limit(1)
  if (value) {
    return value.ownerId === user.id || (staff && canStaffAccessRequest(user, value)) ? { kind: "request_value", ...value } : null
  }

  const [deliverable] = await db
    .select({
      rowId: requestDeliverable.id,
      requestId: request.id,
      ownerId: request.userId,
      assignedTo: request.assignedTo,
      fileUrl: requestDeliverable.fileUrl,
      fileName: requestDeliverable.fileName,
    })
    .from(requestDeliverable)
    .innerJoin(request, eq(request.id, requestDeliverable.requestId))
    .where(
      staff
        ? eq(requestDeliverable.publicId, publicId)
        : and(eq(requestDeliverable.publicId, publicId), isNull(requestDeliverable.archivedAt))
    )
    .limit(1)
  // Personnel : un agent ne lit que les demandes assignées ou non assignées (D9).
  if (deliverable && (deliverable.ownerId === user.id || (staff && canStaffAccessRequest(user, deliverable)))) {
    return { kind: "request_deliverable", ...deliverable }
  }
  return null
}

export async function GET(
  incomingRequest: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser()
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  }

  const { id } = await params
  // Identifiant public (UUID) ; un ancien lien numérique ou malformé renvoie 404.
  const publicId = parsePublicId(id)
  if (!publicId) {
    return new NextResponse("Document introuvable", { status: 404 })
  }

  const document = await findDownloadTarget(publicId, user)
  if (!document || !document.fileUrl) {
    return new NextResponse("Document introuvable", { status: 404 })
  }

  const blob = await get(document.fileUrl, { access: "private" })
  if (!blob || blob.statusCode !== 200) {
    return new NextResponse("Document introuvable", { status: 404 })
  }

  await db.insert(auditLog).values({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: document.kind === "request_deliverable" ? "DELIVERABLE_ACCESSED" : "DOCUMENT_ACCESSED",
    entityType: document.kind,
    entityId: String(document.rowId),
    details: JSON.stringify({ requestId: document.requestId, fileName: document.fileName }),
    ipAddress: incomingRequest.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
  })

  // Ne jamais servir un type hors liste blanche avec son Content-Type d'origine :
  // un HTML/SVG s'exécuterait sur notre domaine dans la session de l'agent.
  const contentType = isDeliverableUploadType(blob.blob.contentType)
    ? blob.blob.contentType
    : "application/octet-stream"
  const fileName = (document.fileName || "document").replace(/[\r\n"\\]/g, "_")
  const asciiName = fileName.replace(/[^\x20-\x7e]/g, "_")

  return new NextResponse(blob.stream, {
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
