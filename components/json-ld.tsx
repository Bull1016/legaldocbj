import { serializeJsonLd } from "@/lib/seo"

type JsonLdData = Record<string, unknown>

/**
 * Données structurées schema.org. Seul usage autorisé de `dangerouslySetInnerHTML` sur du
 * contenu saisi : `serializeJsonLd` échappe `<`, `>` et `&`, le texte ne peut pas fermer le script.
 */
export function JsonLd({ data }: { data: JsonLdData | JsonLdData[] | null }) {
  if (!data || (Array.isArray(data) && data.length === 0)) return null
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(data) }} />
}
