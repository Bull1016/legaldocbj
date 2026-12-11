import type { Metadata } from "next"
import { SiteHeader } from "@/components/site-header"
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { MessageSquare, Scale, ShieldCheck } from "lucide-react"
import { LegalAdviceForm } from "@/components/legal-advice-form"

export const metadata: Metadata = {
  title: "Conseil juridique",
  description: "Posez votre question à un juriste et recevez une réponse écrite, pour votre entreprise ou votre situation personnelle.",
  alternates: { canonical: "/conseil-juridique" },
}

// Page serveur : seul le formulaire est interactif.
export default function ConseilJuridiquePage() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <SiteHeader />
      <main id="contenu" className="flex-1 container mx-auto px-4 py-12 max-w-4xl">
        <div className="text-center mb-10">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-primary/10 text-primary rounded-full text-xs font-semibold mb-3 border border-primary/20">
            <Scale className="w-4 h-4" aria-hidden="true" /> Conseil &amp; Consultation Juridique
          </div>
          <h1 className="text-3xl font-extrabold text-foreground">Posez votre question à un Juriste Expert</h1>
          <p className="text-muted-foreground mt-2 text-sm max-w-2xl mx-auto">
            Obtenez des réponses précises et personnalisées sous 24h par nos juristes qualifiés en droit des affaires et fiscalité béninoise/OHADA.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          <div className="space-y-4">
            <Card className="shadow-sm">
              <CardHeader className="p-5">
                <ShieldCheck className="w-8 h-8 text-success mb-2" aria-hidden="true" />
                <CardTitle className="text-base font-bold text-foreground">Conseils 100% Confidentiels</CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Nos juristes sont soumis au secret professionnel strict. Vos données et questions restent confidentielles.
                </CardDescription>
              </CardHeader>
            </Card>

            <Card className="shadow-sm">
              <CardHeader className="p-5">
                <MessageSquare className="w-8 h-8 text-primary mb-2" aria-hidden="true" />
                <CardTitle className="text-base font-bold text-foreground">Réponse sous 24h ouvrées</CardTitle>
                <CardDescription className="text-xs text-muted-foreground">
                  Un juriste dédié analyse votre situation et vous répond directement dans votre espace client.
                </CardDescription>
              </CardHeader>
            </Card>
          </div>

          <div className="md:col-span-2">
            <LegalAdviceForm />
          </div>
        </div>
      </main>
    </div>
  )
}
