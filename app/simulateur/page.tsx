import type { Metadata } from "next"
import { SiteHeader } from "@/components/site-header"
import { Calculator } from "lucide-react"
import { CreationCostSimulator } from "@/components/creation-cost-simulator"

export const metadata: Metadata = {
  title: "Simulateur de coût de création",
  description: "Estimez le coût de création de votre entreprise au Bénin selon sa forme juridique et son capital.",
  alternates: { canonical: "/simulateur" },
}

// Page serveur : seul le simulateur est interactif.
export default function SimulateurPage() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <SiteHeader />
      <main id="contenu" className="flex-1 container mx-auto px-4 py-12 max-w-4xl">
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-success/15 text-success rounded-full text-xs font-semibold mb-3 border border-success/30">
            <Calculator className="w-4 h-4" aria-hidden="true" /> Simulateur Gratuit &amp; Estimation Fiscale
          </div>
          <h1 className="text-3xl font-extrabold text-foreground">Simulateur de Coût de Création d&apos;Entreprise</h1>
          <p className="text-muted-foreground mt-2 text-sm max-w-xl mx-auto">
            Estimez instantanément les frais officiels d&apos;immatriculation et les charges fiscales au Bénin (Tarifs APIEX &amp; Notaire).
          </p>
        </div>

        <CreationCostSimulator />
      </main>
    </div>
  )
}
