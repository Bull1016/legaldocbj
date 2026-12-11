import type { Metadata } from "next"
import { SiteHeader } from "@/components/site-header"
import { HelpCircle } from "lucide-react"
import { LegalFormQuiz } from "@/components/legal-form-quiz"

export const metadata: Metadata = {
  title: "Quelle forme juridique choisir ?",
  description: "SARL, SUARL, SA ou entreprise individuelle : trouvez en quelques questions la forme adaptée à votre projet au Bénin.",
  alternates: { canonical: "/quiz-forme-juridique" },
}

// Page serveur : seul le quiz est interactif.
export default function QuizFormeJuridiquePage() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <SiteHeader />
      <main id="contenu" className="flex-1 container mx-auto px-4 py-12 max-w-2xl">
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-warning/15 text-warning-foreground rounded-full text-xs font-semibold mb-3 border border-warning/30">
            <HelpCircle className="w-4 h-4" aria-hidden="true" /> Assistant d’Orientation Juridique
          </div>
          <h1 className="text-3xl font-extrabold text-foreground">Quel statut juridique choisir ?</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Répondez à 4 questions simples pour identifier la forme juridique la plus adaptée à votre projet au Bénin (Droit OHADA).
          </p>
        </div>

        <LegalFormQuiz />
      </main>
    </div>
  )
}
