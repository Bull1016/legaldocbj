import type { Metadata } from "next"

// La page est un composant client : ses métadonnées sont déclarées ici (lot F4).
export const metadata: Metadata = {
  title: "Conseil juridique",
  description: "Posez votre question à un juriste et recevez une réponse écrite, pour votre entreprise ou votre situation personnelle.",
  alternates: { canonical: "/conseil-juridique" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
