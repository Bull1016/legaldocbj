import { eq } from "drizzle-orm"
import { NextResponse } from "next/server"
import { db } from "@/lib/db"
import { auditLog, invoice } from "@/lib/db/schema"
import { buildInvoicePdf, invoiceFileName } from "@/lib/invoice-pdf"
import { logger } from "@/lib/logger"
import { parsePublicId } from "@/lib/public-id"
import { isStaff } from "@/lib/roles"
import { getSessionUser } from "@/lib/session"

/**
 * Reçu PDF d'un paiement, désigné par son UUID public, généré à la demande.
 * Accès : le client payeur ou le personnel. Chaque téléchargement est journalisé.
 */
export async function GET(
  incomingRequest: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const user = await getSessionUser()
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  }

  const { id } = await params
  const publicId = parsePublicId(id)
  if (!publicId) {
    return new NextResponse("Reçu introuvable", { status: 404 })
  }

  const [row] = await db.select().from(invoice).where(eq(invoice.publicId, publicId)).limit(1)
  // Même réponse pour un reçu inexistant et celui d'un autre client.
  if (!row || (row.userId !== user.id && !isStaff(user.role))) {
    return new NextResponse("Reçu introuvable", { status: 404 })
  }

  let pdf: Uint8Array
  try {
    pdf = await buildInvoicePdf(row)
  } catch (error) {
    logger.error("Génération du reçu PDF impossible", { invoiceId: row.id, error })
    return new NextResponse("Reçu momentanément indisponible", { status: 500 })
  }

  await db.insert(auditLog).values({
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    action: "INVOICE_ACCESSED",
    entityType: "invoice",
    entityId: String(row.id),
    details: JSON.stringify({ number: row.number }),
    ipAddress: incomingRequest.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null,
  })

  const fileName = invoiceFileName(row.number)
  return new NextResponse(Buffer.from(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${fileName}"`,
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  })
}
