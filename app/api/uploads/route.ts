import { handleUpload, type HandleUploadBody } from "@vercel/blob/client"
import { NextResponse } from "next/server"
import { getSessionUser } from "@/lib/session"
import { ALLOWED_UPLOAD_TYPES, MAX_UPLOAD_BYTES, userUploadPrefix } from "@/lib/uploads"

// Délivre un jeton de téléversement direct navigateur → Vercel Blob (contourne la
// limite de 1 Mo des server actions). Le contenu réel est revérifié à la création
// de la demande (propriété, type, magic bytes) : voir createRequest.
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
        if (!pathname.startsWith(userUploadPrefix(user.id)) || pathname.includes("..")) {
          throw new Error("Chemin de téléversement non autorisé")
        }
        return {
          allowedContentTypes: Object.keys(ALLOWED_UPLOAD_TYPES),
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
