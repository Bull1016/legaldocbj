import { eq } from "drizzle-orm"
import { NextResponse } from "next/server"
import { canStaffAccessRequest } from "@/lib/request-access"
import { buildActFile } from "@/lib/acts"
import { staffNeedsTwoFactor } from "@/lib/authz"
import { db } from "@/lib/db"
import { auditLog, request, requestAct } from "@/lib/db/schema"
import { parsePublicId } from "@/lib/public-id"
import { isStaff } from "@/lib/roles"
import { getSessionUser } from "@/lib/session"

/**
 * Brouillon d'un acte généré (lot E1), en Word (par défaut) ou PDF : réservé au personnel
 * avec 2FA, pour relire ou retravailler l'acte hors de la plateforme. Journalisé. Le
 * client n'y a jamais accès (404) : il ne reçoit l'acte qu'une fois publié comme document.
 */
export async function GET(incomingRequest: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getSessionUser()
  if (!user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })

  const { id } = await params
  const publicId = parsePublicId(id)
  if (!publicId || !isStaff(user.role) || staffNeedsTwoFactor(user)) {
    return new NextResponse("Acte introuvable", { status: 404 })
  }

  const [act] = await db
    .select({
      id: requestAct.id,
      label: requestAct.label,
      content: requestAct.content,
      reference: request.reference,
      assignedTo: request.assignedTo,
    })
    .from(requestAct)
    .innerJoin(request, eq(request.id, requestAct.requestId))
    .where(eq(requestAct.publicId, publicId))
    .limit(1)
  // Demande assignée à un autre agent : 404 comme un acte inexistant (D9).
  if (!act || !canStaffAccessRequest(user, act)) return new NextResponse("Acte introuvable", { status: 404 })

  const format = new URL(incomingRequest.url).searchParams.get("format") === "pdf" ? "pdf" : "docx"
  const file = await buildActFile(act.label, act.content, format)

  await db.insert(auditLog).values({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: "ACT_DRAFT_ACCESSED",
    entityType: "request_act",
    entityId: String(act.id),
    details: JSON.stringify({ reference: act.reference, format }),
    ipAddress: incomingRequest.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
  })

  return new NextResponse(Buffer.from(file.bytes), {
    headers: {
      "Content-Type": file.contentType,
      "Content-Disposition": `attachment; filename="brouillon_${file.fileName}"`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
