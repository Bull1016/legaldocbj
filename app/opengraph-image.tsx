import { OG_CONTENT_TYPE, OG_SIZE, renderOgImage } from "@/lib/og-image"

export const alt = "LegalDoc BJ — Créez et gérez votre entreprise au Bénin"
export const size = OG_SIZE
export const contentType = OG_CONTENT_TYPE

export default function Image() {
  return renderOgImage({
    title: "Créez et gérez votre entreprise au Bénin",
    subtitle: "Statuts, immatriculation, modifications, dissolution, marques et démarches des particuliers.",
  })
}
