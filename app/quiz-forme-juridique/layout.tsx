import type { Metadata } from "next"

// La page est un composant client : ses métadonnées sont déclarées ici (lot F4).
export const metadata: Metadata = {
  title: "Quelle forme juridique choisir ?",
  description: "SARL, SUARL, SA ou entreprise individuelle : trouvez en quelques questions la forme adaptée à votre projet au Bénin.",
  alternates: { canonical: "/quiz-forme-juridique" },
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
