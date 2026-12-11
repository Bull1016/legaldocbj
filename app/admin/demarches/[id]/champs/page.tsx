import { notFound } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { getAdminPageUser } from "@/lib/authz"
import { db } from "@/lib/db"
import { documentType } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { loadFormDefinition } from "@/lib/questionnaire"
import { getPricingCatalog } from "@/lib/offers"
import { QuestionnaireEditor } from "@/components/questionnaire-editor/questionnaire-editor"

export const dynamic = "force-dynamic"

export default async function DemarcheFieldsPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  await getAdminPageUser()

  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()

  // Load the document type
  const [docType] = await db
    .select()
    .from(documentType)
    .where(eq(documentType.publicId, publicId))
    .limit(1)

  if (!docType) notFound()

  const [definition, pricing] = await Promise.all([loadFormDefinition(docType.id), getPricingCatalog(docType.id)])

  return (
    <QuestionnaireEditor
      documentTypeId={docType.publicId}
      documentTypeName={docType.name}
      definition={definition}
      pricing={pricing}
    />
  )
}
