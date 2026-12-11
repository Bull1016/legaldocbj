import type { MetadataRoute } from "next"
import { buildSitemap } from "@/lib/sitemap"

// Lu en base à chaque demande (pas au build : la base n'y est pas disponible).
export const dynamic = "force-dynamic"

export default function sitemap(): Promise<MetadataRoute.Sitemap> {
  return buildSitemap()
}
