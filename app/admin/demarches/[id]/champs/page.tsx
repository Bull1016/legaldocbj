import { notFound } from "next/navigation"
import { parsePublicId } from "@/lib/public-id"
import { getAdminPageUser } from "@/lib/authz"
import { db } from "@/lib/db"
import { documentType } from "@/lib/db/schema"
import { eq } from "drizzle-orm"
import { adminGetDocumentFields } from "@/lib/admin-queries"
import { DemarcheFieldsEditor } from "@/components/demarche-fields-editor"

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

  // Load fields
  const fields = await adminGetDocumentFields(docType.id)

  return (
    <DemarcheFieldsEditor
      documentTypeId={docType.publicId}
      documentTypeName={docType.name}
      initialFields={fields}
    />
  )
}
