import { notFound } from "next/navigation"
import { asc, eq } from "drizzle-orm"
import { parsePublicId } from "@/lib/public-id"
import { getAdminPageUser } from "@/lib/authz"
import { db } from "@/lib/db"
import { documentType, legalTemplate } from "@/lib/db/schema"
import { loadActLinks } from "@/lib/acts"
import { loadFormDefinition } from "@/lib/questionnaire"
import { ActTemplatesEditor } from "@/components/act-templates-editor"

export const dynamic = "force-dynamic"

/** Modèles d'actes d'une démarche et correspondance avec son questionnaire (lot E1). */
export default async function DemarcheActsPage({ params }: { params: Promise<{ id: string }> }) {
  await getAdminPageUser()
  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()

  const [docType] = await db.select().from(documentType).where(eq(documentType.publicId, publicId)).limit(1)
  if (!docType) notFound()

  const [definition, links, templates] = await Promise.all([
    loadFormDefinition(docType.id),
    loadActLinks(docType.id),
    db
      .select({ id: legalTemplate.publicId, title: legalTemplate.title, content: legalTemplate.content, published: legalTemplate.published })
      .from(legalTemplate)
      .orderBy(asc(legalTemplate.title)),
  ])

  return (
    <ActTemplatesEditor
      documentTypeId={docType.publicId}
      documentTypeName={docType.name}
      definition={definition}
      templates={templates}
      initialLinks={links.map((l) => ({
        templateId: l.templatePublicId,
        label: l.label,
        format: l.format,
        active: l.active,
        mapping: l.mapping,
      }))}
    />
  )
}
