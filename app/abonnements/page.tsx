import type { Metadata } from "next"
import Link from "next/link"
import { SiteHeader } from "@/components/site-header"
import { SubscribeButton } from "@/components/subscribe-button"
import { buttonVariants } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card"
import { Check, ShieldCheck, Zap, Building, Crown } from "lucide-react"
import { PLANS } from "@/lib/plans"
import { formatPrice } from "@/lib/status"
import { cn } from "@/lib/utils"

const PLAN_ICONS = { starter: ShieldCheck, pro: Zap, enterprise: Crown } as const

export const metadata: Metadata = {
  title: "Solutions entreprises",
  description: "Secrétariat juridique en abonnement pour les entreprises au Bénin : suivi de vos obligations et accompagnement par nos juristes.",
  alternates: { canonical: "/abonnements" },
}

// Page serveur : seul le bouton de souscription est interactif.
export default function AbonnementsSolutionsPage() {
  return (
    <div className="min-h-screen bg-background flex flex-col">
      <SiteHeader />
      <main id="contenu" className="flex-1 container mx-auto px-4 py-12 max-w-5xl">
        <div className="text-center mb-12 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-warning/15 text-warning rounded-full text-xs font-semibold mb-3 border border-warning/30">
            <Building className="w-4 h-4" aria-hidden="true" /> Abonnements Solutions Entreprises
          </div>
          <h1 className="text-3xl font-extrabold text-foreground text-balance">Externalisez votre Secrétariat Juridique</h1>
          <p className="text-muted-foreground mt-2 text-sm">
            Nos juristes et une plateforme complète en abonnement mensuel pour assurer la conformité juridique et fiscale permanente de votre entreprise.
          </p>
        </div>

        <div className="mx-auto grid max-w-xl grid-cols-1 gap-8 pt-3 lg:max-w-none lg:grid-cols-3">
          {PLANS.map((p) => {
            const IconComp = PLAN_ICONS[p.id]
            return (
              <Card
                key={p.id}
                className={`relative flex flex-col justify-between overflow-visible border ${
                  p.highlight
                    ? "border-primary shadow-lg ring-2 ring-primary bg-card"
                    : "border-border bg-card shadow-sm"
                }`}
              >
                {p.highlight && (
                  <div className="absolute -top-3 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-primary px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-primary-foreground shadow-sm">
                    Recommandé
                  </div>
                )}
                <div>
                  <CardHeader className="p-6 border-b border-border">
                    <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center mb-3">
                      <IconComp className="w-5 h-5 text-primary" aria-hidden="true" />
                    </div>
                    <CardTitle className="text-xl font-bold text-foreground">{p.name}</CardTitle>
                    <div className="mt-3 flex items-baseline gap-1">
                      <span className="text-3xl font-black text-foreground tabular-nums">
                        {p.price === null ? "Sur devis" : formatPrice(p.price)}
                      </span>
                      {p.price !== null && <span className="text-xs font-medium text-muted-foreground">/ 30 jours</span>}
                    </div>
                    <CardDescription className="text-xs text-muted-foreground mt-2 leading-relaxed">
                      {p.description}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-6 space-y-3 text-xs">
                    <p className="font-bold text-foreground mb-1">Inclus dans cette offre :</p>
                    {p.features.map((f, idx) => (
                      <div key={idx} className="flex items-start gap-2">
                        <Check className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden="true" />
                        <span className="text-muted-foreground leading-tight">{f}</span>
                      </div>
                    ))}
                  </CardContent>
                </div>
                <CardFooter className="p-6 pt-0">
                  {p.id === "enterprise" ? (
                    <Link
                      href="/conseil-juridique"
                      className={cn(
                        buttonVariants({ variant: p.highlight ? "default" : "secondary" }),
                        "w-full rounded-xl py-5 font-bold",
                      )}
                    >
                      Demander un devis
                    </Link>
                  ) : (
                    <SubscribeButton planId={p.id} planName={p.name} highlight={Boolean(p.highlight)} />
                  )}
                </CardFooter>
              </Card>
            )
          })}
        </div>
      </main>
    </div>
  )
}
