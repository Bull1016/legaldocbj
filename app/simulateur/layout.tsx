import type { Metadata } from "next"

// La page est un composant client : ses métadonnées sont déclarées ici (lot F4).
export const metadata: Metadata = {
  title: "Simulateur de coût de création",
  description: "Estimez le coût de création de votre entreprise au Bénin selon sa forme juridique et son capital.",
  alternates: { canonical: "/simulateur" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
