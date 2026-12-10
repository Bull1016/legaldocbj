import { getDocumentTypeBySlug } from "@/lib/queries"
import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from "@/lib/og-image"
import { truncateText } from "@/lib/service-content"

export const alt = "Démarche LegalDoc BJ"
export const size = OG_SIZE
export const contentType = OG_CONTENT_TYPE
// Lu en base à la demande (pas au build).
export const dynamic = "force-dynamic"

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const service = await getDocumentTypeBySlug(slug)
  if (!service) return renderOgImage({ title: "LegalDoc BJ" })
  const subtitle = service.tagline || service.description
  return renderOgImage({
    eyebrow: service.category,
    title: service.name,
    subtitle: subtitle ? truncateText(subtitle, 140) : null,
  })
}
