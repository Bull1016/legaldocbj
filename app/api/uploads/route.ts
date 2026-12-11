import { handleUpload, type HandleUploadBody } from "@vercel/blob/client"
import { eq } from "drizzle-orm"
import { NextResponse } from "next/server"
import { staffNeedsTwoFactor } from "@/lib/authz"
import { db } from "@/lib/db"
import { request } from "@/lib/db/schema"
import { isStaff } from "@/lib/roles"
import { canStaffAccessRequest } from "@/lib/request-access"
import { getSessionUser } from "@/lib/session"
import {
  ALLOWED_UPLOAD_TYPES,
  DELIVERABLE_UPLOAD_TYPES,
  MAX_UPLOAD_BYTES,
  parseDeliverablePathname,
  userUploadPrefix,
} from "@/lib/uploads"

// Délivre un jeton de téléversement direct navigateur → Vercel Blob (contourne la
// limite de 1 Mo des server actions). Le contenu réel est revérifié par l'action qui
// enregistre le fichier (propriété, type, magic bytes) : voir createRequest et
// addDeliverableAction.
//
// Deux préfixes :
//  - requests/{userId}/ : pièces du client, pour lui-même ;
//  - deliverables/{requestPublicId}/ : documents finaux, réservés au personnel (2FA).
export async function POST(req: Request) {
  let body: HandleUploadBody
  try {
    body = (await req.json()) as HandleUploadBody
  } catch {
    return NextResponse.json({ error: "Requête invalide" }, { status: 400 })
  }

  // Seule la génération de jeton est utilisée ; on n'expose pas de callback.
  if (body?.type !== "blob.generate-client-token") {
    return NextResponse.json({ error: "Requête invalide" }, { status: 400 })
  }

  const user = await getSessionUser()
  if (!user) {
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  }

  try {
    const result = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const allowedContentTypes = await authorizeUploadPath(pathname, user)
        return {
          allowedContentTypes,
          maximumSizeInBytes: MAX_UPLOAD_BYTES,
          addRandomSuffix: true,
          allowOverwrite: false,
          validUntil: Date.now() + 5 * 60 * 1000,
        }
      },
    })
    return NextResponse.json(result)
  } catch (error) {
    const message = error instanceof Error ? error.message : "Téléversement refusé"
    return NextResponse.json({ error: message }, { status: 400 })
  }
}

/** Types autorisés pour ce chemin, ou exception si l'utilisateur ne peut pas y écrire. */
async function authorizeUploadPath(
  pathname: string,
  user: NonNullable<Awaited<ReturnType<typeof getSessionUser>>>
): Promise<string[]> {
  if (pathname.includes("..")) throw new Error("Chemin de téléversement non autorisé")

  if (pathname.startsWith("deliverables/")) {
    if (!isStaff(user.role) || staffNeedsTwoFactor(user)) {
      throw new Error("Chemin de téléversement non autorisé")
    }
    const requestPublicId = parseDeliverablePathname(pathname)
    if (!requestPublicId) throw new Error("Chemin de téléversement non autorisé")
    const [target] = await db
      .select({ id: request.id, assignedTo: request.assignedTo })
      .from(request)
      .where(eq(request.publicId, requestPublicId))
      .limit(1)
    if (!target || !canStaffAccessRequest(user, target)) throw new Error("Demande introuvable")
    return Object.keys(DELIVERABLE_UPLOAD_TYPES)
  }

  if (!pathname.startsWith(userUploadPrefix(user.id))) {
    throw new Error("Chemin de téléversement non autorisé")
  }
  return Object.keys(ALLOWED_UPLOAD_TYPES)
}
