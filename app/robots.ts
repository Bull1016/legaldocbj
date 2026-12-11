import type { MetadataRoute } from "next"
import { absoluteUrl } from "@/lib/seo"

// Lot F4 : espaces privés et routes techniques hors index.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/admin", "/dashboard", "/compte", "/api/", "/desinscription", "/reinitialiser-mot-de-passe", "/services/*/commencer"],
    },
    sitemap: absoluteUrl("/sitemap.xml"),
  }
}
