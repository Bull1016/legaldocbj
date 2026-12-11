import { notFound } from "next/navigation"
import { eq } from "drizzle-orm"
import { parsePublicId } from "@/lib/public-id"
import { getAdminPageUser } from "@/lib/authz"
import { db } from "@/lib/db"
import { documentType } from "@/lib/db/schema"
import { ServiceContentEditor } from "@/components/service-content-editor"

export const dynamic = "force-dynamic"

/** Contenu de la page publique d'une démarche (lot F2). */
export default async function DemarcheContentPage({ params }: { params: Promise<{ id: string }> }) {
  await getAdminPageUser()
  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()

  const [docType] = await db.select().from(documentType).where(eq(documentType.publicId, publicId)).limit(1)
  if (!docType) notFound()

  return (
    <ServiceContentEditor
      initial={{
        id: docType.publicId,
        name: docType.name,
        slug: docType.slug,
        description: docType.description,
        tagline: docType.tagline,
        delayLabel: docType.delayLabel,
        includes: docType.includes,
        steps: docType.steps,
        faq: docType.faq,
        seoTitle: docType.seoTitle,
        seoDescription: docType.seoDescription,
        sortOrder: docType.sortOrder,
      }}
    />
  )
}
