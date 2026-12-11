import { notFound } from "next/navigation"
import { eq } from "drizzle-orm"
import { parsePublicId } from "@/lib/public-id"
import { getAdminPageUser } from "@/lib/authz"
import { db } from "@/lib/db"
import { documentType } from "@/lib/db/schema"
import { loadPricingCatalog } from "@/lib/offers"
import { OffersEditor } from "@/components/offers-editor"

export const dynamic = "force-dynamic"

/** Formules, frais légaux et options d'une démarche (lot D). */
export default async function DemarcheOffersPage({ params }: { params: Promise<{ id: string }> }) {
  await getAdminPageUser()
  const { id } = await params
  const publicId = parsePublicId(id) ?? notFound()

  const [docType] = await db.select().from(documentType).where(eq(documentType.publicId, publicId)).limit(1)
  if (!docType) notFound()

  // Formules et options inactives comprises : l'admin peut les réactiver.
  const catalog = await loadPricingCatalog(docType.id, { includeInactive: true })

  return (
    <OffersEditor
      documentTypeId={docType.publicId}
      documentTypeName={docType.name}
      initialOffers={catalog.offers.map((o) => ({ ...o, active: catalog.active.offers.get(o.key) ?? true }))}
      initialOptions={catalog.options.map((o) => ({ ...o, active: catalog.active.options.get(o.key) ?? true }))}
    />
  )
}
