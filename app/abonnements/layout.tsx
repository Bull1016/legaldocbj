import type { Metadata } from "next"

// La page est un composant client : ses métadonnées sont déclarées ici (lot F4).
export const metadata: Metadata = {
  title: "Solutions entreprises",
  description: "Secrétariat juridique en abonnement pour les entreprises au Bénin : suivi de vos obligations et accompagnement par nos juristes.",
  alternates: { canonical: "/abonnements" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
